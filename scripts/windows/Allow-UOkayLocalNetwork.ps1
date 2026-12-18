#requires -RunAsAdministrator
$ErrorActionPreference = "Stop"

$tcpRule = "UOkay-Local-Development-TCP"
$udpRule = "UOkay-Local-Development-UDP"

if (-not (Get-NetFirewallRule -Name $tcpRule -ErrorAction SilentlyContinue)) {
  New-NetFirewallRule `
    -Name $tcpRule `
    -DisplayName "UOkay local development (TCP 8080, 8081, 7880, 7881)" `
    -Direction Inbound `
    -Action Allow `
    -Protocol TCP `
    -LocalPort 8080,8081,7880,7881 `
    -RemoteAddress LocalSubnet `
    -Profile Any `
    -EdgeTraversalPolicy Block | Out-Null
}

if (-not (Get-NetFirewallRule -Name $udpRule -ErrorAction SilentlyContinue)) {
  New-NetFirewallRule `
    -Name $udpRule `
    -DisplayName "UOkay local development (UDP 7882)" `
    -Direction Inbound `
    -Action Allow `
    -Protocol UDP `
    -LocalPort 7882 `
    -RemoteAddress LocalSubnet `
    -Profile Any `
    -EdgeTraversalPolicy Block | Out-Null
}

Get-NetFirewallRule -Name $tcpRule,$udpRule |
  Select-Object DisplayName,Enabled,Profile,Action,Direction
