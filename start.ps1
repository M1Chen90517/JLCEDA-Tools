$proxy = Get-ItemProperty 'HKCU:/Software/Microsoft/Windows/CurrentVersion/Internet Settings'
if (!$env:HTTPS_PROXY -and $proxy.ProxyEnable -and $proxy.ProxyServer -match '^127\.0\.0\.1:[0-9]+$') {
  $env:HTTPS_PROXY = 'http://' + $proxy.ProxyServer
}
node (Join-Path $PSScriptRoot 'bridge.js')
