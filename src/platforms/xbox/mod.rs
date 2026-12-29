use super::*;
pub fn scan() -> Vec<Game> {
    // Constant script only. No IPC input ever becomes a script or shell argument.
    let script = r#"$ErrorActionPreference='SilentlyContinue'
 [Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
 Get-AppxPackage -PackageTypeFilter Main | ForEach-Object {
 $pkg=$_
 if($pkg.InstallLocation -and (Test-Path -LiteralPath (Join-Path $pkg.InstallLocation 'MicrosoftGame.config'))){
 $manifest=Get-AppxPackageManifest -Package $pkg.PackageFullName
 foreach($app in $manifest.Package.Applications.Application){
 [pscustomobject]@{id=$pkg.PackageFamilyName+'!'+$app.Id;title=$app.VisualElements.DisplayName;name=$pkg.Name;folder=$pkg.InstallLocation} | ConvertTo-Json -Compress
 }
 }
 }"#;
    let Ok(data) = crate::system::powershell(script) else {
        return vec![];
    };
    data.lines()
        .filter_map(|line| {
            let v: serde_json::Value = serde_json::from_str(line).ok()?;
            let key = v["id"].as_str()?;
            let (a, b) = key.split_once('!')?;
            if !safe_key(a) || !safe_key(b) {
                return None;
            }
            let title = v["title"]
                .as_str()
                .filter(|s| !s.starts_with("ms-resource:"))
                .unwrap_or(v["name"].as_str()?);
            Some(Game::new(
                "xbox",
                key,
                title,
                Path::new(v["folder"].as_str()?),
            ))
        })
        .collect()
}
