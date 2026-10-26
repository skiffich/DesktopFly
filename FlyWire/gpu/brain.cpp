#define NOMINMAX
#include <windows.h>
#include <d3d11.h>
#include <d3dcompiler.h>
#include <dxgi1_6.h>
#include <wrl/client.h>
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <iostream>
#include <stdexcept>
#include <string>
#include <vector>
using Microsoft::WRL::ComPtr;

static void check(HRESULT result) {
    if (FAILED(result)) throw std::runtime_error("Direct3D failure: " + std::to_string((unsigned)result));
}
static bool read(void* data, size_t bytes) {
    size_t done = 0;
    while (done < bytes) {
        DWORD received = 0;
        if (!ReadFile(GetStdHandle(STD_INPUT_HANDLE), (char*)data + done,
            (DWORD)std::min(bytes - done, (size_t)(1 << 24)), &received, nullptr) || !received) {
            if (!done) return false;
            throw std::runtime_error("Truncated GPU request");
        }
        done += received;
    }
    return true;
}
static void write(const void* data, size_t bytes) {
    while (bytes) {
        DWORD sent = 0;
        if (!WriteFile(GetStdHandle(STD_OUTPUT_HANDLE), data, (DWORD)std::min(bytes, (size_t)(1 << 24)), &sent, nullptr) || !sent)
            throw std::runtime_error("GPU response pipe closed");
        data = (const char*)data + sent; bytes -= sent;
    }
}
template<class T> static std::vector<T> receive(size_t count) {
    std::vector<T> data(std::max(count, (size_t)1));
    if (count && !read(data.data(), count * sizeof(T))) throw std::runtime_error("Missing graph data");
    return data;
}
struct State { float v=0, adaptation=0, rate=0, current=0; uint32_t refractory=0; int32_t lastSpike=-100000; uint32_t spiked=0, padding=0; };
struct Config { uint32_t count, tick; float scale; uint32_t groups; };
static_assert(sizeof(State) == 32 && sizeof(Config) == 16, "GPU protocol layout");

struct Buffer {
    ComPtr<ID3D11Buffer> data, staging;
    ComPtr<ID3D11ShaderResourceView> view;
    ComPtr<ID3D11UnorderedAccessView> output;
};
static Buffer buffer(ID3D11Device* device, UINT count, UINT stride, const void* initial, bool writable=false) {
    Buffer result;
    D3D11_BUFFER_DESC desc{};
    desc.ByteWidth = std::max(1u, count) * stride;
    desc.Usage = D3D11_USAGE_DEFAULT;
    desc.BindFlags = D3D11_BIND_SHADER_RESOURCE | (writable ? D3D11_BIND_UNORDERED_ACCESS : 0);
    desc.MiscFlags = D3D11_RESOURCE_MISC_BUFFER_STRUCTURED;
    desc.StructureByteStride = stride;
    D3D11_SUBRESOURCE_DATA content{}; content.pSysMem = initial;
    check(device->CreateBuffer(&desc, initial ? &content : nullptr, &result.data));
    D3D11_SHADER_RESOURCE_VIEW_DESC srv{};
    srv.ViewDimension = D3D11_SRV_DIMENSION_BUFFER; srv.Buffer.NumElements = std::max(1u,count);
    check(device->CreateShaderResourceView(result.data.Get(), &srv, &result.view));
    if (writable) {
        D3D11_UNORDERED_ACCESS_VIEW_DESC uav{};
        uav.ViewDimension = D3D11_UAV_DIMENSION_BUFFER; uav.Buffer.NumElements = std::max(1u,count);
        check(device->CreateUnorderedAccessView(result.data.Get(), &uav, &result.output));
        desc.Usage = D3D11_USAGE_STAGING; desc.BindFlags = 0;
        desc.CPUAccessFlags = D3D11_CPU_ACCESS_READ; desc.MiscFlags = 0; desc.StructureByteStride = 0;
        check(device->CreateBuffer(&desc, nullptr, &result.staging));
    }
    return result;
}
static void sendBuffer(ID3D11DeviceContext* context, Buffer& value, size_t bytes) {
    context->CopyResource(value.staging.Get(), value.data.Get());
    D3D11_MAPPED_SUBRESOURCE mapped{};
    check(context->Map(value.staging.Get(), 0, D3D11_MAP_READ, 0, &mapped));
    write(mapped.pData, bytes);
    context->Unmap(value.staging.Get(), 0);
}

int wmain(int argc, wchar_t** argv) {
    try {
        if (argc != 2) throw std::runtime_error("Expected a compute shader path");
        uint32_t init[4];
        if (!read(init,sizeof(init)) || init[0] != 0x31595746 || !init[1] || init[1] > 2000000 ||
            init[2] > 100000000 || !init[3] || init[3] > 16) throw std::runtime_error("Invalid GPU graph header");
        const UINT n=init[1], edges=init[2], groups=init[3];
        auto offsets=receive<uint32_t>(n+1), sources=receive<uint32_t>(edges);
        auto weights=receive<float>(edges); auto codes=receive<uint32_t>(n);
        if (offsets.front()!=0 || offsets[n]!=edges || !std::is_sorted(offsets.begin(),offsets.end()))
            throw std::runtime_error("Invalid incoming offsets");
        for (UINT e=0;e<edges;e++) if (sources[e]>=n || !std::isfinite(weights[e])) throw std::runtime_error("Invalid GPU edge");
        for (auto code:codes) if(code>=groups) throw std::runtime_error("Invalid GPU group");

        ComPtr<IDXGIFactory6> factory;
        check(CreateDXGIFactory1(IID_PPV_ARGS(&factory)));
        ComPtr<IDXGIAdapter1> adapter;
        ComPtr<ID3D11Device> device; ComPtr<ID3D11DeviceContext> context;
        DXGI_ADAPTER_DESC1 adapterInfo{};
        for (UINT i=0;;i++) {
            adapter.Reset();
            HRESULT result=factory->EnumAdapterByGpuPreference(i,DXGI_GPU_PREFERENCE_HIGH_PERFORMANCE,IID_PPV_ARGS(&adapter));
            if (result==DXGI_ERROR_NOT_FOUND) break;
            check(result); check(adapter->GetDesc1(&adapterInfo));
            if (adapterInfo.Flags & DXGI_ADAPTER_FLAG_SOFTWARE) continue;
            D3D_FEATURE_LEVEL level=D3D_FEATURE_LEVEL_11_0;
            if (SUCCEEDED(D3D11CreateDevice(adapter.Get(),D3D_DRIVER_TYPE_UNKNOWN,nullptr,0,&level,1,
                D3D11_SDK_VERSION,&device,nullptr,&context))) break;
        }
        if (!device) throw std::runtime_error("No hardware Direct3D 11 compute adapter");
        ComPtr<ID3DBlob> shaderCode, errors;
        HRESULT compiled=D3DCompileFromFile(argv[1],nullptr,nullptr,"main","cs_5_0",
            D3DCOMPILE_ENABLE_STRICTNESS|D3DCOMPILE_IEEE_STRICTNESS|D3DCOMPILE_OPTIMIZATION_LEVEL3,0,&shaderCode,&errors);
        if (FAILED(compiled)) throw std::runtime_error(errors ? (char*)errors->GetBufferPointer() : "Compute shader compilation failed");
        ComPtr<ID3D11ComputeShader> shader;
        check(device->CreateComputeShader(shaderCode->GetBufferPointer(),shaderCode->GetBufferSize(),nullptr,&shader));
        auto offsetBuffer=buffer(device.Get(),n+1,4,offsets.data());
        auto sourceBuffer=buffer(device.Get(),edges,4,sources.data());
        auto weightBuffer=buffer(device.Get(),edges,4,weights.data());
        auto groupBuffer=buffer(device.Get(),n,4,codes.data());
        offsets.clear(); sources.clear(); weights.clear(); codes.clear();
        sources.shrink_to_fit(); weights.shrink_to_fit();
        std::vector<State> initial(n);
        auto stateA=buffer(device.Get(),n,sizeof(State),initial.data(),true);
        auto stateB=buffer(device.Get(),n,sizeof(State),initial.data(),true);
        auto input=buffer(device.Get(),n,4,nullptr), impulses=buffer(device.Get(),n,4,nullptr);
        auto flow=buffer(device.Get(),groups*groups,4,nullptr,true);
        ComPtr<ID3D11Buffer> constants;
        D3D11_BUFFER_DESC cb{}; cb.ByteWidth=sizeof(Config); cb.Usage=D3D11_USAGE_DEFAULT; cb.BindFlags=D3D11_BIND_CONSTANT_BUFFER;
        check(device->CreateBuffer(&cb,nullptr,&constants));
        context->CSSetShader(shader.Get(),nullptr,0); context->CSSetConstantBuffers(0,1,constants.GetAddressOf());
        char hello[256]{}; memcpy(hello,"FWG1",4); memcpy(hello+4,&n,4); memcpy(hello+8,&adapterInfo.VendorId,4);
        int length=WideCharToMultiByte(CP_UTF8,0,adapterInfo.Description,-1,hello+16,240,nullptr,nullptr)-1;
        if(length<0)throw std::runtime_error("Invalid adapter name"); memcpy(hello+12,&length,4); write(hello,sizeof(hello));

        std::vector<float> external(n), stimuli(n); Config config{}; UINT previousTick=0;
        while (read(&config,sizeof(config))) {
            if(config.count!=n || config.groups!=groups || config.tick!=previousTick+1 ||
                !std::isfinite(config.scale) || config.scale<0 || config.scale>1) throw std::runtime_error("Invalid GPU step header");
            if(!read(external.data(),n*4ull)||!read(stimuli.data(),n*4ull))throw std::runtime_error("Missing GPU inputs");
            for(UINT i=0;i<n;i++)if(!std::isfinite(external[i])||!std::isfinite(stimuli[i]))throw std::runtime_error("Invalid GPU input");
            context->UpdateSubresource(constants.Get(),0,nullptr,&config,0,0);
            context->UpdateSubresource(input.data.Get(),0,nullptr,external.data(),0,0);
            context->UpdateSubresource(impulses.data.Get(),0,nullptr,stimuli.data(),0,0);
            const UINT clear[4]{}; context->ClearUnorderedAccessViewUint(flow.output.Get(),clear);
            ID3D11ShaderResourceView* views[]={offsetBuffer.view.Get(),sourceBuffer.view.Get(),weightBuffer.view.Get(),
                stateA.view.Get(),groupBuffer.view.Get(),input.view.Get(),impulses.view.Get()};
            ID3D11UnorderedAccessView* outputs[]={stateB.output.Get(),flow.output.Get()};
            context->CSSetShaderResources(0,7,views); context->CSSetUnorderedAccessViews(0,2,outputs,nullptr);
            context->Dispatch((n+127)/128,1,1);
            ID3D11ShaderResourceView* emptyViews[7]{}; ID3D11UnorderedAccessView* emptyOutputs[2]{};
            context->CSSetShaderResources(0,7,emptyViews); context->CSSetUnorderedAccessViews(0,2,emptyOutputs,nullptr);
            sendBuffer(context.Get(),stateB,n*sizeof(State)); sendBuffer(context.Get(),flow,groups*groups*4ull);
            std::swap(stateA,stateB); previousTick=config.tick;
        }
        return 0;
    } catch(const std::exception& error) { std::cerr<<error.what()<<std::endl; return 1; }
}
