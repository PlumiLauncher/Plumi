# Make a per-user Windows Installer package for the integration host only.
# No custom actions, network requests, auto-start registration or elevation.
param([string]$Destination)
$ErrorActionPreference='Stop'
$root=(Resolve-Path "$PSScriptRoot/../..").Path
if(!$Destination){$Destination=Join-Path $root 'preview'}
$out=(Resolve-Path $Destination).Path
$work=New-Item -ItemType Directory (Join-Path $out ([guid]::NewGuid().ToString('N')))
$msi=Join-Path $work.FullName 'Plumi-Preview-x64.msi'
function New-PackageGuid { return [guid]::NewGuid().ToString('B').ToUpperInvariant() }
function Invoke-InstallerMethod($Object,[string]$Method,[object[]]$Values=@()){
 return $Object.GetType().InvokeMember($Method,'InvokeMethod',$null,$Object,$Values)
}
function Invoke-DatabaseSql([string]$Query,$Record=$null){
 $view=Invoke-InstallerMethod $db 'OpenView' @($Query)
 try{
 if($null -eq $Record){$null=Invoke-InstallerMethod $view Execute}
 else{$null=Invoke-InstallerMethod $view Execute @($Record)}
 }catch{throw "SQL $Query failed. $_"}finally{$null=Invoke-InstallerMethod $view Close}
}
function Add-MsiTable([string]$Name,[string]$Columns){Invoke-DatabaseSql ('CREATE TABLE @'+$Name+'@ ('+$Columns+')').Replace('@',[char]96)}
function Add-MsiRow([string]$Table,[hashtable]$Values){
 $names=@();$data=@()
 foreach($pair in $Values.GetEnumerator()){
 $names+=('@'+$pair.Key+'@')
 if($pair.Value -is [int]){$data+=$pair.Value}else{$data+=("'"+([string]$pair.Value).Replace("'","''")+"'")}
 }
 Invoke-DatabaseSql ("INSERT INTO @$Table@ ("+($names -join ',')+") VALUES ("+($data -join ',')+")").Replace('@',[char]96)
}
function Add-MsiStream([string]$Table,[string]$Name,[string]$File){
 $r=Invoke-InstallerMethod $installer CreateRecord @(1)
 $null=Invoke-InstallerMethod $r SetStream @(1,$File)
 $field='Data'
 Invoke-DatabaseSql ("INSERT INTO @$Table@ (@Name@,@$field@) VALUES ('$Name',?)").Replace('@',[char]96) $r
}
$installer=New-Object -ComObject WindowsInstaller.Installer
$db=Invoke-InstallerMethod $installer OpenDatabase @([string]$msi,[int]3)
$summary=$db.GetType().InvokeMember('SummaryInformation','GetProperty',$null,$db,@(20))
$fields=@{1=1252;2='Installation Database';3='Plumi Windows Preview';4='Plumi';7='x64;1033';9=(New-PackageGuid);14=500;15=10;18='Plumi preview packaging';19=2}
foreach($entry in $fields.GetEnumerator()){
 $null=$summary.GetType().InvokeMember('Property','SetProperty',$null,$summary,@($entry.Key,$entry.Value))
}
$null=Invoke-InstallerMethod $summary Persist
Add-MsiTable 'Property' '@Property@ CHAR(72) NOT NULL, @Value@ LONGCHAR NOT NULL LOCALIZABLE PRIMARY KEY @Property@'
Add-MsiTable 'Directory' '@Directory@ CHAR(72) NOT NULL, @Directory_Parent@ CHAR(72), @DefaultDir@ CHAR(255) NOT NULL LOCALIZABLE PRIMARY KEY @Directory@'
Add-MsiTable 'Feature' '@Feature@ CHAR(38) NOT NULL, @Feature_Parent@ CHAR(38), @Title@ CHAR(64) LOCALIZABLE, @Description@ CHAR(255) LOCALIZABLE, @Display@ SHORT, @Level@ SHORT NOT NULL, @Directory_@ CHAR(72), @Attributes@ SHORT NOT NULL PRIMARY KEY @Feature@'
Add-MsiTable 'Component' '@Component@ CHAR(72) NOT NULL, @ComponentId@ CHAR(38), @Directory_@ CHAR(72) NOT NULL, @Attributes@ SHORT NOT NULL, @Condition@ CHAR(255), @KeyPath@ CHAR(72) PRIMARY KEY @Component@'
Add-MsiTable 'FeatureComponents' '@Feature_@ CHAR(38) NOT NULL, @Component_@ CHAR(72) NOT NULL PRIMARY KEY @Feature_@, @Component_@'
Add-MsiTable 'File' '@File@ CHAR(72) NOT NULL, @Component_@ CHAR(72) NOT NULL, @FileName@ CHAR(255) NOT NULL LOCALIZABLE, @FileSize@ LONG NOT NULL, @Version@ CHAR(72), @Language@ CHAR(20), @Attributes@ SHORT, @Sequence@ SHORT NOT NULL PRIMARY KEY @File@'
Add-MsiTable 'Media' '@DiskId@ SHORT NOT NULL, @LastSequence@ SHORT NOT NULL, @DiskPrompt@ CHAR(64) LOCALIZABLE, @Cabinet@ CHAR(255), @VolumeLabel@ CHAR(32), @Source@ CHAR(72) PRIMARY KEY @DiskId@'
Add-MsiTable 'Shortcut' '@Shortcut@ CHAR(72) NOT NULL, @Directory_@ CHAR(72) NOT NULL, @Name@ CHAR(128) NOT NULL LOCALIZABLE, @Component_@ CHAR(72) NOT NULL, @Target@ CHAR(255) NOT NULL, @Arguments@ CHAR(255), @Description@ CHAR(255) LOCALIZABLE, @Hotkey@ SHORT, @Icon_@ CHAR(72), @IconIndex@ SHORT, @ShowCmd@ SHORT, @WkDir@ CHAR(72) PRIMARY KEY @Shortcut@'
Add-MsiTable 'Icon' '@Name@ CHAR(72) NOT NULL, @Data@ OBJECT NOT NULL PRIMARY KEY @Name@'
Add-MsiTable 'InstallExecuteSequence' '@Action@ CHAR(72) NOT NULL, @Condition@ CHAR(255), @Sequence@ SHORT PRIMARY KEY @Action@'
Add-MsiTable 'AdminExecuteSequence' '@Action@ CHAR(72) NOT NULL, @Condition@ CHAR(255), @Sequence@ SHORT PRIMARY KEY @Action@'
$admin=@{CostInitialize=800;FileCost=900;CostFinalize=1000;InstallValidate=1400;InstallInitialize=1500;InstallAdminPackage=3900;InstallFiles=4000;InstallFinalize=6600}
foreach($p in $admin.GetEnumerator()){Add-MsiRow AdminExecuteSequence @{Action=$p.Key;Sequence=$p.Value}}
$properties=@{ProductCode='{D4049015-386F-49CA-9A5B-ED51842BA50F}';UpgradeCode='{141DDD4D-C414-45E5-A30F-F2F2F74F66EE}';ProductName='Plumi Windows Preview';ProductVersion='0.2.1';ProductLanguage='1033';Manufacturer='Plumi';ARPPRODUCTICON='Plumi.ico';INSTALLLEVEL='1';ARPNOMODIFY='1';LIMITUI='1'}
foreach($p in $properties.GetEnumerator()){Add-MsiRow Property @{Property=$p.Key;Value=$p.Value}}
Add-MsiRow Directory @{Directory='TARGETDIR';DefaultDir='SourceDir'}
foreach($dir in @('LocalAppDataFolder','ProgramMenuFolder')){Add-MsiRow Directory @{Directory=$dir;Directory_Parent='TARGETDIR';DefaultDir='.'}}
Add-MsiRow Directory @{Directory='APPDIR';Directory_Parent='LocalAppDataFolder';DefaultDir='PLUMIPRE|PlumiPreview'}
Add-MsiRow Directory @{Directory='DIST';Directory_Parent='APPDIR';DefaultDir='dist'}
Add-MsiRow Directory @{Directory='ASSETS';Directory_Parent='DIST';DefaultDir='assets'}
Add-MsiRow Feature @{Feature='Plumi';Title='Plumi';Display=1;Level=1;Attributes=0}
$sequence=@{CostInitialize=800;FileCost=900;CostFinalize=1000;InstallValidate=1400;InstallInitialize=1500;ProcessComponents=1600;UnpublishFeatures=1800;RemoveShortcuts=3200;RemoveFiles=3500;InstallFiles=4000;CreateShortcuts=4500;RegisterUser=6000;RegisterProduct=6100;PublishFeatures=6300;PublishProduct=6400;InstallFinalize=6600}
foreach($p in $sequence.GetEnumerator()){Add-MsiRow InstallExecuteSequence @{Action=$p.Key;Sequence=$p.Value}}
$files=@(Get-Item "$root/preview/Plumi.exe","$root/preview/host.exe","$root/preview/Microsoft.Web.WebView2.Core.dll","$root/preview/Microsoft.Web.WebView2.Wpf.dll","$root/preview/WebView2Loader.dll","$root/dist/index.html") + @(Get-ChildItem "$root/dist/assets" -File | Sort-Object Name)
if(Test-Path "$root/NOTICE.txt"){$files+=Get-Item "$root/NOTICE.txt"}
$ddf=@('.OPTION EXPLICIT','.Set CabinetNameTemplate=Plumi.cab','.Set DiskDirectoryTemplate=.','.Set MaxDiskSize=0','.Set CompressionType=MSZIP','.Set Cabinet=on','.Set Compress=on')
$i=0
foreach($file in $files){
 $i++; $name="File$i"; $comp="C$i"
 $folder=if($file.Directory.Name -eq 'assets'){'ASSETS'}elseif($file.Directory.Name -eq 'dist'){'DIST'}else{'APPDIR'}
 $filename=if($file.BaseName.Length -gt 8){"PLUMI$i"+$file.Extension+'|'+$file.Name}else{$file.Name}
 Add-MsiRow Component @{Component=$comp;ComponentId=(New-PackageGuid);Directory_=$folder;Attributes=256;KeyPath=$name}
 Add-MsiRow FeatureComponents @{Feature_='Plumi';Component_=$comp}
 Add-MsiRow File @{File=$name;Component_=$comp;FileName=$filename;FileSize=[int]$file.Length;Attributes=16384;Sequence=$i}
 $ddf+=('"'+$file.FullName+'" '+$name)
}
Add-MsiRow Media @{DiskId=1;LastSequence=$i;Cabinet='#Plumi.cab'}
Add-MsiRow Shortcut @{Shortcut='StartMenu';Directory_='ProgramMenuFolder';Name='PLUMIPRE|Plumi Preview';Component_='C1';Target='[#File1]';Icon_='Plumi.ico';IconIndex=0;WkDir='APPDIR'}
Push-Location -LiteralPath $work.FullName
try{
 Set-Content 'build.ddf' $ddf -Encoding ASCII
 & makecab.exe /F build.ddf | Out-Null
 if($LASTEXITCODE){throw 'Could not create the cabinet'}
 Add-MsiStream '_Streams' 'Plumi.cab' (Join-Path $work.FullName 'Plumi.cab')
 Add-MsiStream 'Icon' 'Plumi.ico' (Join-Path $root 'src-tauri/icons/icon.ico')
 $null=Invoke-InstallerMethod $db Commit
}finally{Pop-Location}
# Release the database before a verifier reopens the package in this process.
foreach($object in @($summary,$db,$installer)){
 if([Runtime.InteropServices.Marshal]::IsComObject($object)){
  $null=[Runtime.InteropServices.Marshal]::FinalReleaseComObject($object)
 }
}
[GC]::Collect()
[GC]::WaitForPendingFinalizers()
Write-Output $msi
