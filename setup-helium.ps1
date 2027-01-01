# Optional Windows setup. Run manually in PowerShell 7, no administrator rights.
[CmdletBinding()]
param([Parameter(Mandatory)][ValidatePattern('^[1-9][0-9]{4,14}$')][string]$OwnerQQ,
      [Parameter(Mandatory)][switch]$UnbilledProject,
      [switch]$AutoVideo,
      [ValidateRange(0,65535)][int]$LoopbackProxyPort=0)
$ErrorActionPreference='Stop'
if (!$UnbilledProject -or !$IsWindows -or $PSVersionTable.PSVersion.Major -lt 7) {throw 'Windows PowerShell 7 and confirmed unbilled project required'}
$dir=Join-Path $env:LOCALAPPDATA 'WhaleLife-Helium'
if (Test-Path -LiteralPath $dir) {throw 'Configuration exists. Back it up outside the project before reconfiguring.'}
$python=(Get-Command python.exe -CommandType Application|Select-Object -First 1).Source
$ffmpeg=(Get-Command ffmpeg.exe -CommandType Application|Select-Object -First 1).Source
& $python -I -B -c 'import requests'
if($LASTEXITCODE){throw 'Python requests required'}
function Get-HeliumDigest([byte[]]$Data) {
 [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($Data)).ToLowerInvariant()
}
$secret=Read-Host 'Google API key for the unbilled project' -AsSecureString
if($secret.Length -lt 20){throw 'Invalid key'}
$raw=[Text.Encoding]::UTF8.GetBytes([Net.NetworkCredential]::new('', $secret).Password)
try {
 $blob=[Security.Cryptography.ProtectedData]::Protect($raw,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)
 $cfg=@{enabled=$true;autoVideo=$AutoVideo.IsPresent;owner=(Get-HeliumDigest ([Text.Encoding]::UTF8.GetBytes("direct:"+$OwnerQQ)));keyHash=(Get-HeliumDigest $raw);python=$python;ffmpeg=$ffmpeg;loopbackProxyPort=$LoopbackProxyPort}
 New-Item -ItemType Directory -Path $dir|Out-Null
 [IO.File]::WriteAllBytes((Join-Path $dir 'free.dpapi'),$blob)
 $cfg|ConvertTo-Json|Set-Content -LiteralPath (Join-Path $dir 'settings.json') -Encoding utf8NoBOM
} finally {[Array]::Clear($raw,0,$raw.Length);$secret.Dispose()}

