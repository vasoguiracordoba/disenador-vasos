$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
pnpm exec supabase migration up --local
if ($LASTEXITCODE) { throw 'Falló la migración local' }
$stack = pnpm exec supabase status -o json | Out-String | ConvertFrom-Json
if (([Uri]$stack.API_URL).Host -notin @('localhost','127.0.0.1') -or !$stack.SERVICE_ROLE_KEY) {throw 'Se requiere Supabase local'}
$settings = [ordered]@{
  NEXT_PUBLIC_SUPABASE_URL=$stack.API_URL
  NEXT_PUBLIC_SUPABASE_ANON_KEY=$stack.ANON_KEY
  SUPABASE_SERVICE_ROLE_KEY=$stack.SERVICE_ROLE_KEY
  R2_ENDPOINT='http://127.0.0.1:8787/cdn-cgi/local/r2/s3'
  R2_BUCKET='finished-designs'
  R2_ACCESS_KEY_ID='local-access-key-id'
  R2_SECRET_ACCESS_KEY='local-secret-access-key'
}
$existing = if (Test-Path .env.local) { [IO.File]::ReadAllText((Resolve-Path .env.local)) } else { '' }
foreach($name in $settings.Keys) {
  if ($existing -notmatch "(?m)^$name=") {
    $existing += [Environment]::NewLine + $name + '=' + $settings[$name]
  }
}
[IO.File]::WriteAllText((Join-Path (Get-Location) '.env.local'),$existing)
