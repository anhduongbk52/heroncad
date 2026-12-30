# Checks the files made by "npm run dist": product name and version must match package.json. Prints the SHA-256 of the installer.
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
$version = (Get-Content (Join-Path $root 'package.json') -Raw | ConvertFrom-Json).version
$setup = Join-Path $root "release/HeronCAD-Setup-$version.exe"
$bad = 0
foreach ($file in $setup, (Join-Path $root 'release/win-unpacked/HeronCAD.exe')) {
  $info = (Get-Item $file).VersionInfo
  $product = "$($info.ProductVersion)".Trim() -replace '^(\d+\.\d+\.\d+)\.0$', '$1'
  Write-Output "$(Split-Path $file -Leaf): $("$($info.ProductName)".Trim()) $product"
  if ("$($info.ProductName)".Trim() -cne 'HeronCAD' -or $product -cne $version) { Write-Output "::error::$(Split-Path $file -Leaf) must be HeronCAD $version"; $bad = 1 }
}
Write-Output "SHA-256 $((Get-FileHash $setup -Algorithm SHA256).Hash.ToLower())  $(Split-Path $setup -Leaf)"
exit $bad
