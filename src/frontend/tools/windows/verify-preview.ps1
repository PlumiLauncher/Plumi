# Read the embedded MSI cabinet with Windows Installer APIs, extract it to a fresh
# directory under the provided scratch folder and compare all files with the build.
param([Parameter(Mandatory)][string]$Package,[Parameter(Mandatory)][string]$Scratch)
$ErrorActionPreference='Stop'
$root=(Resolve-Path "$PSScriptRoot/../..").Path
$local=(Resolve-Path -LiteralPath $Package).Path
$dir=New-Item -ItemType Directory (Join-Path (Resolve-Path -LiteralPath $Scratch) ([guid]::NewGuid().ToString("N")))
if (-not ('PlumiMsiReader' -as [type])) {
Add-Type -TypeDefinition @'
using System;
using System.IO;
using System.Runtime.InteropServices;
public static class PlumiMsiReader {
 [DllImport("msi.dll",CharSet=CharSet.Unicode)] static extern uint MsiOpenDatabaseW(string file,IntPtr readOnly,out uint db);
 [DllImport("msi.dll",CharSet=CharSet.Unicode)] static extern uint MsiDatabaseOpenViewW(uint db,string sql,out uint view);
 [DllImport("msi.dll")] static extern uint MsiViewExecute(uint view,uint record);
 [DllImport("msi.dll")] static extern uint MsiViewFetch(uint view,out uint record);
 [DllImport("msi.dll")] static extern uint MsiRecordReadStream(uint record,uint field,byte[] data,ref uint count);
 [DllImport("msi.dll")] static extern uint MsiCloseHandle(uint handle);
 static void Check(uint rc){if(rc!=0)throw new Exception("MSI error "+rc);}
 public static void Extract(string package,string path){
 uint db=0,view=0,record=0;
 try{
 Check(MsiOpenDatabaseW(package,IntPtr.Zero,out db));
 Check(MsiDatabaseOpenViewW(db,"SELECT Data FROM _Streams WHERE Name='Plumi.cab'",out view));
 Check(MsiViewExecute(view,0));Check(MsiViewFetch(view,out record));
 using(var f=File.Create(path)){
 var b=new byte[65536];
 for(;;){uint n=(uint)b.Length;Check(MsiRecordReadStream(record,1,b,ref n));if(n==0)break;f.Write(b,0,(int)n);}
 }
 }finally{if(record!=0)MsiCloseHandle(record);if(view!=0)MsiCloseHandle(view);if(db!=0)MsiCloseHandle(db);}
 }
}
'@
}
$cab=Join-Path $dir.FullName 'verified.cab'
[PlumiMsiReader]::Extract($local,$cab)
& "$env:WINDIR\System32\expand.exe" $cab '-F:*' $dir.FullName | Out-Null
if($LASTEXITCODE){throw 'Cabinet could not be read'}
$files=@(Get-Item "$root/preview/Plumi.exe","$root/preview/host.exe","$root/preview/Microsoft.Web.WebView2.Core.dll","$root/preview/Microsoft.Web.WebView2.Wpf.dll","$root/preview/WebView2Loader.dll","$root/dist/index.html") + @(Get-ChildItem "$root/dist/assets" -File | Sort-Object Name)
if(Test-Path "$root/NOTICE.txt"){$files+=Get-Item "$root/NOTICE.txt"}
$i=0
foreach($file in $files){
 $i++
 $actual=(Get-FileHash -LiteralPath (Join-Path $dir.FullName "File$i")).Hash
 if($actual -ne (Get-FileHash -LiteralPath $file.FullName).Hash){throw "Different content for $($file.Name)"}
}
Write-Output "Verified $i embedded files against the original binaries and assets."
