using System;
using System.Drawing;
internal static class DesktopSceneTests {
    static void Check(bool value){if(!value)throw new Exception("Visibility test failed");}
    public static void Main(){
        Rectangle bin=new Rectangle(40,60,60,80);
        Check(DesktopScene.IsUncovered(bin,new Rectangle[0]));
        Check(!DesktopScene.IsUncovered(bin,new[]{new Rectangle(70,90,500,500)}));
        Check(!DesktopScene.IsUncovered(bin,new[]{bin}));
        Check(DesktopScene.IsUncovered(bin,new[]{new Rectangle(100,60,50,80)}));
        Check(!DesktopScene.IsUncovered(Rectangle.Empty,new Rectangle[0]));
        Check(DesktopScene.BinFull().HasValue);
        Console.WriteLine("PASS: clear, partial and full occlusion; touching edges; missing icon.");
    }
}
