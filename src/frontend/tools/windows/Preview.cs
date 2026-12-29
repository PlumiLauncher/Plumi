// Windows preview host. WebView2 SDK assemblies ship beside the executable.
using System;
using System.IO;
using System.Linq;
using System.Text;
using System.Windows;
using System.Windows.Shell;
using System.Diagnostics;
using System.Threading;
using System.Reflection;
using System.Web.Script.Serialization;
using System.Collections.Generic;
using Microsoft.Web.WebView2.Wpf;
using Microsoft.Web.WebView2.Core;
using Forms = System.Windows.Forms;

[assembly: AssemblyTitle("Plumi")]
[assembly: AssemblyProduct("Plumi")]
[assembly: AssemblyDescription("Plumi Windows Preview")]
[assembly: AssemblyVersion("0.2.1.0")]
[assembly: AssemblyFileVersion("0.2.1.0")]
public class Preview {
 static readonly string Root=AppDomain.CurrentDomain.BaseDirectory;
 static readonly string Diagnostics=Environment.GetEnvironmentVariable("PLUMI_SMOKE_OUTPUT")??Root;
 static readonly string AppDir=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"app.plumi.preview");
 static readonly JavaScriptSerializer Json=new JavaScriptSerializer {MaxJsonLength=20000000};
 static Window win;
 static Forms.NotifyIcon tray;
 static Process backend;
 static WebView2 view;
 static bool exit;
 static bool test;
 static string shortcut="";
 static readonly string origin="https://plumi.invalid/";
 [STAThread] public static void Main(string[] args){
 test=args.Contains("--smoke-test");
 shortcut=args.FirstOrDefault(a=>a.StartsWith("--game="))??"";
 if(shortcut!="")shortcut="game/"+shortcut.Substring(7);
 try{
 bool created;
 using(Mutex single=new Mutex(true,"Local\\PlumiPreview"+(test?"Test":""),out created)){
 if(!created){
 if(test)throw new InvalidOperationException("Another Plumi smoke test is running.");
 using(var evt=EventWaitHandle.OpenExisting("Local\\ShowPlumiPreview"))evt.Set();return;
 }
 Run();
 }
 }catch(Exception e){Fail(e);}
 }
 static void Fail(Exception e){
 Environment.ExitCode=1;
 if(test)File.WriteAllText(Path.Combine(Diagnostics,"test-result.txt"),e.ToString());else MessageBox.Show(e is WebView2RuntimeNotFoundException ? "Install Microsoft Edge WebView2 Runtime, then reopen Plumi." : e.Message,"Plumi",MessageBoxButton.OK,MessageBoxImage.Error);
 if(win!=null){exit=true;win.Close();}
 }
 static void Show(string action){
 win.Show();if(win.WindowState==WindowState.Minimized)win.WindowState=WindowState.Normal;win.Activate();if(action!="")Signal(action);
 }
 static void Signal(string action){if(view.CoreWebView2!=null)view.CoreWebView2.PostWebMessageAsJson(Json.Serialize(new{push=new{ @event="navigate",action=action }}));}
 static void Run(){
 if(!test)Directory.CreateDirectory(AppDir);
 var app=new Application();
 win=new Window{Title="Plumi",Width=1300,Height=816,MinHeight=630,MinWidth=936,WindowStartupLocation=WindowStartupLocation.CenterScreen,WindowStyle=WindowStyle.None,Background=new System.Windows.Media.SolidColorBrush(System.Windows.Media.Color.FromRgb(18,18,20))};
 WindowChrome.SetWindowChrome(win,new WindowChrome{CaptionHeight=0,CornerRadius=new CornerRadius(0),GlassFrameThickness=new Thickness(0),ResizeBorderThickness=new Thickness(6)});
 var boundsFile=Path.Combine(AppDir,"bounds.txt");
 if(!test&&File.Exists(boundsFile)){
 try{var b=Rect.Parse(File.ReadAllText(boundsFile));if(b.IntersectsWith(new Rect(SystemParameters.VirtualScreenLeft,SystemParameters.VirtualScreenTop,SystemParameters.VirtualScreenWidth,SystemParameters.VirtualScreenHeight))){win.WindowStartupLocation=WindowStartupLocation.Manual;win.Left=b.Left;win.Top=b.Top;win.Width=b.Width;win.Height=b.Height;}}catch{}
 }
 var cfg=new ProcessStartInfo(Path.Combine(Root,"host.exe"),test?"--isolated":""){WorkingDirectory=Root,UseShellExecute=false,RedirectStandardOutput=true,RedirectStandardInput=true,CreateNoWindow=true,StandardOutputEncoding=new UTF8Encoding(false)};
 backend=new Process{StartInfo=cfg,EnableRaisingEvents=true};
 backend.Start();
 var input=new StreamWriter(backend.StandardInput.BaseStream,new UTF8Encoding(false)){AutoFlush=true};
 backend.OutputDataReceived+=(s,e)=>{if(e.Data!=null)win.Dispatcher.BeginInvoke(new Action(()=>{if(!exit&&view.CoreWebView2!=null)view.CoreWebView2.PostWebMessageAsJson(e.Data);}));};
 backend.Exited+=(s,e)=>win.Dispatcher.BeginInvoke(new Action(()=>{if(!exit)Fail(new Exception("The Plumi library process stopped."));}));
 backend.BeginOutputReadLine();
 var evt=new EventWaitHandle(false,EventResetMode.AutoReset,test?"Local\\ShowPlumiPreviewTest":"Local\\ShowPlumiPreview");
 ThreadPool.RegisterWaitForSingleObject(evt,(s,b)=>win.Dispatcher.BeginInvoke(new Action(()=>Show(""))),null,-1,false);
 tray=new Forms.NotifyIcon{Icon=System.Drawing.Icon.ExtractAssociatedIcon(Assembly.GetExecutingAssembly().Location),Text="Plumi",Visible=!test};
 var menu=new Forms.ContextMenuStrip();
 foreach(string name in new[]{"Open Plumi","Recently Played","Settings","Exit"}){
 var key=name=="Open Plumi"?"":name.Split(' ')[0].ToLowerInvariant();if(key=="recently")key="recent";
 menu.Items.Add(name,null,(s,e)=>Show(key));
 }
 tray.ContextMenuStrip=menu;tray.DoubleClick+=(s,e)=>Show("");
 view=new WebView2();win.Content=view;
 win.Closing+=(s,e)=>{if(!exit&&view.CoreWebView2!=null){e.Cancel=true;Signal("close");}};
 win.Closed+=(s,e)=>{exit=true;tray.Dispose();input.Close();if(!test)File.WriteAllText(boundsFile,win.RestoreBounds.ToString(System.Globalization.CultureInfo.InvariantCulture));view.Dispose();};
 win.Loaded+=async (s,e)=>{
 try {
 var env=await CoreWebView2Environment.CreateAsync(null,Path.Combine(test?Diagnostics:AppDir,"WebView"),new CoreWebView2EnvironmentOptions());
 await view.EnsureCoreWebView2Async(env);
 var w=view.CoreWebView2;
 w.Settings.AreDefaultContextMenusEnabled=false;w.Settings.AreDevToolsEnabled=false;w.Settings.IsStatusBarEnabled=false;w.Settings.IsZoomControlEnabled=false;
 w.SetVirtualHostNameToFolderMapping("plumi.invalid",Path.Combine(Root,"dist"),CoreWebView2HostResourceAccessKind.Deny);
 w.NavigationStarting+=(sender,arg)=>{if(arg.Uri!=origin+"index.html")arg.Cancel=true;};
 w.NewWindowRequested+=(sender,arg)=>arg.Handled=true;
 w.WebMessageReceived+=(sender,arg)=>{
 if(arg.Source!=origin+"index.html")return;
 var raw=arg.WebMessageAsJson;
 var data=Json.Deserialize<Dictionary<string,object>>(raw);
 if(!data.ContainsKey("id"))return;
 if(!data.ContainsKey("desktop")){input.WriteLine(raw);return;}
 var id=data["id"];var action=(string)data["desktop"];var value=data.ContainsKey("value")?(string)data["value"]:"";
 object response=null;string error=null;
 try {switch(action){
 case "config": response=new{version="0.2.1",updates=false,preview=true,shortcut=shortcut,autostart=Startup(null)};break;
 case "autostart":Startup(value=="true");break;
 case "minimize":win.WindowState=WindowState.Minimized;break;
 case "maximize":win.WindowState=win.WindowState==WindowState.Maximized?WindowState.Normal:WindowState.Maximized;break;
 case "drag":try{win.DragMove();}catch(InvalidOperationException){}break;
 case "exit":exit=true;win.Close();return;
 case "hide":win.Hide();break;
 case "notify":tray.ShowBalloonTip(4000,"Plumi",value,Forms.ToolTipIcon.Info);break;
 default:error="Unsupported desktop action";break;
 }} catch(Exception issue){error=issue.Message;}
 w.PostWebMessageAsJson(Json.Serialize(new{id=id,data=response,error=error}));
 };
 if(test){w.NavigationCompleted+=async (sender,arg)=>{
 await System.Threading.Tasks.Task.Delay(2800);
 string result=await w.ExecuteScriptAsync("document.body.innerText");
 using(var pic=File.Create(Path.Combine(Diagnostics,"login.png")))await w.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,pic);
 try{
 await Smoke(w);
 File.WriteAllText(Path.Combine(Diagnostics,"test-result.txt"),"Passed");
  }catch(Exception smokeError){Environment.ExitCode=1;File.WriteAllText(Path.Combine(Diagnostics,"test-result.txt"),smokeError.Message+"\\n"+result);}
 exit=true;win.Close();
 };}
 w.Navigate(origin+"index.html");
 }catch(Exception x){Fail(x);}
 };
 if(test){win.ShowInTaskbar=false;win.Opacity=0;}
 app.Run(win);
 }
 static async System.Threading.Tasks.Task Press(CoreWebView2 w,string selector,int delay=280){
 for(int i=0;i<30;i++){
 if(await w.ExecuteScriptAsync("!!document.querySelector("+Json.Serialize(selector)+")")=="true")break;
 await System.Threading.Tasks.Task.Delay(120);
 }
 var found=await w.ExecuteScriptAsync("(()=>{const b=document.querySelector("+Json.Serialize(selector)+"); if(!b||b.disabled)return false;b.click();return true})()");
 if(found!="true"){await Snap(w,"failed");throw new Exception("Expected "+selector);}
 await System.Threading.Tasks.Task.Delay(delay);
 }
 static async System.Threading.Tasks.Task Snap(CoreWebView2 w,string name){
 using(var pic=File.Create(Path.Combine(Diagnostics,name+".png")))await w.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,pic);
 }
 static async System.Threading.Tasks.Task Require(CoreWebView2 w,string js,string reason){
 for(int i=0;i<25;i++){
    if(await w.ExecuteScriptAsync("Boolean("+js+")")=="true")return;
    await System.Threading.Tasks.Task.Delay(110);
 }
 await Snap(w,"failed"); throw new Exception(reason);
 }
 static async System.Threading.Tasks.Task Fill(CoreWebView2 w,string selector,string value){
 await w.ExecuteScriptAsync("(()=>{const input=document.querySelector("+Json.Serialize(selector)+");Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,"+Json.Serialize(value)+");input.dispatchEvent(new Event('input',{bubbles:true}));})()");
 await System.Threading.Tasks.Task.Delay(180);
 }
 static async System.Threading.Tasks.Task Smoke(CoreWebView2 w){
 await Fill(w,".intro input","Plumi");
 await Require(w,"document.querySelector('.intro .avatar')?.textContent==='P'","Initial missing");
 await Press(w,".intro .primary");await Press(w,".step1 .primary",840);await Snap(w,"themes");
 await Press(w,".step2 .primary",800);
 for(int i=0;i<65;i++){if(await w.ExecuteScriptAsync("!!document.querySelector('.step3 .primary:enabled')")=="true")break;await System.Threading.Tasks.Task.Delay(300);}
 await Snap(w,"detected");await Press(w,".step3 .primary");await Press(w,".step4 .primary",400);
 await Press(w,".step5 .primary",1050);
 await Snap(w,"home");await Press(w,".sidebar nav .navitem:nth-child(2)",180);await Snap(w,"deal");
 await System.Threading.Tasks.Task.Delay(770);await Snap(w,"grid");
 if(await w.ExecuteScriptAsync("!!document.querySelector('.game')")=="true"){
 await Press(w,".game .fav");
 await Require(w,"document.querySelector('.game .fav.saved')","Favorite not applied");
 await Press(w,".sidebar nav .navitem:nth-child(3)",900);
 await Require(w,"document.querySelector('.library-page .count')?.textContent==='1'","Favorites count mismatch");
 await Press(w,".game .tools-top .icon:first-child");
 await Press(w,".category-picker .btn");
 await Fill(w,"dialog .field input","Weekend");
 await Press(w,".category-icons .icon:nth-child(3)");await Press(w,"dialog footer .primary",470);
 await Press(w,".category-nav .navitem",850);
 await Require(w,"document.querySelector('.library-page .count')?.textContent==='1' && document.querySelector('.library-page h1')?.textContent.includes('Weekend')","Category not populated");
 await Snap(w,"weekend");
 await Press(w,".sidebar nav .navitem:nth-child(4)",880);await Snap(w,"categories");
 await Press(w,".sidebar nav .navitem:nth-child(2)");
 await Press(w,".segments .icon:nth-child(2)",880);await Snap(w,"list");
 await Press(w,".game-title",960);await Snap(w,"detail");
 await Press(w,".details .tabs button:nth-child(3)");await Press(w,".sidebar nav .navitem:nth-child(2)");
 await Press(w,".segments .icon:first-child");
 }
 await Press(w,".nav-foot .me",800);await Snap(w,"account");
 await w.ExecuteScriptAsync(@"(()=>{const c=document.createElement('canvas');c.width=600;c.height=320;const ctx=c.getContext('2d');ctx.fillStyle='#162944';ctx.fillRect(0,0,600,320);ctx.drawImage(document.querySelector('.wordmark img'),135,0,320,320);c.toBlob(b=>{const transfer=new DataTransfer();transfer.items.add(new File([b],'profile.png',{type:'image/png'}));const el=document.querySelector('input[type=file]');el.files=transfer.files;el.dispatchEvent(new Event('change',{bubbles:true}));});})()");
 await Press(w,".zoom-control .icon:nth-of-type(2)");
 await w.ExecuteScriptAsync("document.querySelector('.crop-frame').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}))");
 await Snap(w,"crop");await Press(w,".crop-dialog .primary",580);
 await Require(w,"document.querySelector('.nav-foot .avatar img')?.naturalWidth===384","Cropped avatar not applied");
 await Snap(w,"avatar");
 await Press(w,".portrait-actions .danger",400);
 await Require(w,"!document.querySelector('.nav-foot .avatar img') && document.querySelector('.nav-foot .avatar').textContent==='P'","Initial not restored");
 await Press(w,".settings .dialogHead button");
 await Press(w,".nav-foot button:nth-child(2)");await Press(w,".settings-main nav button:nth-child(3)");await Snap(w,"appearance");await Press(w,".themes button:nth-child(9)");await Snap(w,"light");await Press(w,".themes button:first-child");
 win.Width=950;win.Height=652;await System.Threading.Tasks.Task.Delay(500);await Snap(w,"small");
 await Press(w,".dialogHead button");await Press(w,".searchBar");await Snap(w,"search");
 await Press(w,".dialogHead button");await Press(w,".nav-foot button:first-child",700);await Snap(w,"editor");await Press(w,".editor .dialogHead button");
 }
 static bool Startup(bool? value){
 try{
 using(var key=Microsoft.Win32.Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run",value.HasValue)){
 if(key==null)return false;
 if(value==true)key.SetValue("PlumiPreview","\""+Assembly.GetExecutingAssembly().Location+"\"");
 if(value==false)key.DeleteValue("PlumiPreview",false);
 return key.GetValue("PlumiPreview")!=null;}
 }catch(System.UnauthorizedAccessException){if(value.HasValue)throw;return false;}
 catch(System.Security.SecurityException){if(value.HasValue)throw;return false;}
 }
}
