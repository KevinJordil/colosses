param([switch]$Stop, [string]$Port = '')
$mine = Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object { $_.CommandLine -like "*tools*simulations*prof*$Port*" }
"a moi : $(@($mine).Count)"
if ($Stop) { $mine | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue } }
