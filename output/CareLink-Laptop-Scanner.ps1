param(
    [ValidatePattern('^COM[0-9]+$')]
    [string]$Port = 'COM5',
    [switch]$Enroll
)

$bridgePath = Join-Path $PSScriptRoot '../carelink-handoff/hardware/carelink_card_bridge.py'
if ($Enroll) {
    $patientUrl = (Read-Host 'Paste the wristband link for the intended test patient').Trim()
    if (-not $patientUrl) { throw 'A wristband link is required.' }
    python $bridgePath --port $Port --enroll $patientUrl
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    Read-Host 'Remove the card, then press Enter to start scanning' | Out-Null
}
python $bridgePath --port $Port
exit $LASTEXITCODE
