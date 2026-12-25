﻿# 本机代理（PowerShell 版，不需要 Node）
# 启动：powershell -ExecutionPolicy Bypass -File ark_proxy.ps1
# 方舟：http://127.0.0.1:8879/v1/images/generations
# MiniMax：http://127.0.0.1:8879/v1/mm/images/generations
# Key 只从本目录 ark_key.txt / mm_key.txt（或环境变量 ARK_KEY / MM_KEY）读取，前端永不出现
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Net.Http
$Latin1 = [Text.Encoding]::GetEncoding(28591)

$Port = if ($env:PORT) { [int]$env:PORT } else { 8879 }
$Root = if ($PSScriptRoot) { $PSScriptRoot } else { (Get-Location).Path }

function Get-KeyFile([string]$envName, [string]$fileName) {
  $k = [Environment]::GetEnvironmentVariable($envName)
  $from = "env $envName"
  $p = Join-Path $Root $fileName
  if (-not $k -and (Test-Path $p)) { $k = (Get-Content $p -Raw -Encoding UTF8).Trim(); $from = $fileName }
  if ($k -and ($k -notmatch '^[\x20-\x7E]+$')) {
    Write-Host "[proxy] $fileName 含中文/全角字符（多为占位符），已忽略" -ForegroundColor Yellow
    return @{ key = ''; from = $from }
  }
  return @{ key = [string]$k; from = $from }
}

$ArkNv = Get-KeyFile 'ARK_KEY' 'ark_key.txt'
$MmNv = Get-KeyFile 'MM_KEY' 'mm_key.txt'
$ArkKey = $ArkNv.key
# Flash 可选独立 key：ark_key_flash.txt（不存在则回退用同一把 key）
$ArkKeyFlash = $ArkKey
$FlashKeyPath = Join-Path $PSScriptRoot 'ark_key_flash.txt'
if (Test-Path $FlashKeyPath) {
  $fk = (Get-Content $FlashKeyPath -Raw).Trim()
  if ($fk) { $ArkKeyFlash = $fk }
}
function KeyFor([string]$model) {
  if ($model -match 'flash') { return $ArkKeyFlash }
  return $ArkKey
}
# 日志同时输出到窗口与 proxy_log.txt（窗口关了也能翻查）
function Log([string]$m) {
  Write-Host $m
  try { Add-Content -Path (Join-Path $PSScriptRoot 'proxy_log.txt') -Value ((Get-Date -Format 'MM-dd HH:mm:ss') + ' ' + $m) -Encoding UTF8 } catch { }
}
$MmKey = $MmNv.key
$ArkBase = if ($env:ARK_BASE) { $env:ARK_BASE } else { 'https://ark.cn-beijing.volces.com/api/v3' }
$DefaultModel = if ($env:ARK_MODEL) { $env:ARK_MODEL } else { 'doubao-seedream-5-0-pro-260628' }
# 局部改字（/ai_edit）单独用 Flash：Pro 会“创意化”重绘，容易加白底板/重排版，改字反而更差
$EditModel = if ($env.ARK_EDIT_MODEL) { $env:ARK_EDIT_MODEL } else { 'doubao-seedream-5-0-flash-260915' }
$MmGroup = [Environment]::GetEnvironmentVariable('MM_GROUP')
if (-not $MmGroup) { $g = Join-Path $Root 'mm_group.txt'; if (Test-Path $g) { $MmGroup = (Get-Content $g -Raw -Encoding UTF8).Trim() } }
if ($MmGroup -and ($MmGroup -notmatch '^[\x20-\x7E]+$')) { $MmGroup = '' }
$MmBases = if ($env:MM_BASE) { $env:MM_BASE.Split(',') } else {
  @('https://api.minimaxi.com/v1/images/generations')
}
$MmBases = @($MmBases | ForEach-Object { $_.Trim() } | Where-Object { $_ })

$Sha8 = { param($s) if (-not $s) { return '-' }
  $sha = [System.Security.Cryptography.SHA256]::Create()
  $b = $sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($s))
  (($b[0..3] | ForEach-Object { $_.ToString('x2') }) -join '') }

Write-Host ("[proxy] 启动 http://127.0.0.1:{0}" -f $Port) -ForegroundColor Green
Write-Host ("[proxy] Ark Key：{0}，长度 {1}，指纹 {2}" -f $ArkNv.from, $ArkKey.Length, (& $Sha8 $ArkKey))
Write-Host ("[proxy] MiniMax Key：{0}，长度 {1}，指纹 {2}{3}" -f $MmNv.from, $MmKey.Length, (& $Sha8 $MmKey), $(if ($MmGroup) { '，GroupId 已配置' } else { '' }))

$HttpClient = New-Object System.Net.Http.HttpClient
$HttpClient.Timeout = [TimeSpan]::FromMinutes(10)

function Invoke-Upstream([string]$Url, [string]$Body, [string]$Bearer) {
  $req = New-Object System.Net.Http.HttpRequestMessage([System.Net.Http.HttpMethod]::Post, $Url)
  $req.Content = New-Object System.Net.Http.StringContent($Body, [Text.Encoding]::UTF8, 'application/json')
  if ($Bearer) { $null = $req.Headers.TryAddWithoutValidation('Authorization', "Bearer $Bearer") }
  $resp = $HttpClient.SendAsync($req).Result
  return @{ status = [int]$resp.StatusCode; text = $resp.Content.ReadAsStringAsync().Result }
}

function ConvertTo-JsonSafe($obj) { return ($obj | ConvertTo-Json -Compress -Depth 8) }

function Send-Response($stream, [int]$code, [string]$body, [string]$cors = 'GET,POST,OPTIONS') {
  $bytes = [Text.Encoding]::UTF8.GetBytes($body)
  $head = @(
    "HTTP/1.1 $code $([System.Net.HttpStatusCode]$code)",
    'Content-Type: application/json; charset=utf-8',
    "Content-Length: $($bytes.Length)",
    'Access-Control-Allow-Origin: *',
    'Access-Control-Allow-Headers: *',
    "Access-Control-Allow-Methods: $cors",
    'Connection: close',
    '', ''
  ) -join "`r`n"
  $hb = [Text.Encoding]::ASCII.GetBytes($head)
  $stream.Write($hb, 0, $hb.Length)
  if ($bytes.Length -gt 0) { $stream.Write($bytes, 0, $bytes.Length) }
  $stream.Flush()
}

function Send-Bytes($stream, [int]$code, [byte[]]$bytes, [string]$type) {
  $head = @(
    "HTTP/1.1 $code $([System.Net.HttpStatusCode]$code)",
    "Content-Type: $type",
    "Content-Length: $($bytes.Length)",
    'Access-Control-Allow-Origin: *',
    'Access-Control-Allow-Headers: *',
    'Access-Control-Allow-Methods: GET,POST,OPTIONS',
    'Cache-Control: public, max-age=86400',
    'Connection: close',
    '', ''
  ) -join "`r`n"
  $hb = [Text.Encoding]::ASCII.GetBytes($head)
  $stream.Write($hb, 0, $hb.Length)
  if ($bytes.Length -gt 0) { $stream.Write($bytes, 0, $bytes.Length) }
  $stream.Flush()
}

function Read-Request($stream) {
  $ms = New-Object System.IO.MemoryStream
  $buf = New-Object byte[] 16384
  $headEnd = -1
  while ($headEnd -lt 0) {
    $n = $stream.Read($buf, 0, $buf.Length)
    if ($n -le 0) { break }
    $ms.Write($buf, 0, $n)
    $arr = $ms.ToArray()
    $txt = $Latin1.GetString($arr)
    $headEnd = $txt.IndexOf("`r`n`r`n")
  }
  $all = $ms.ToArray()
  if ($headEnd -lt 0) { return $null }
  $headText = $Latin1.GetString($all, 0, $headEnd)
  $lines = $headText -split "`r`n"
  $reqLine = $lines[0] -split ' '
  $headers = @{}
  for ($i = 1; $i -lt $lines.Length; $i++) {
    $c = $lines[$i].IndexOf(':')
    if ($c -gt 0) { $headers[$lines[$i].Substring(0, $c).Trim().ToLower()] = $lines[$i].Substring($c + 1).Trim() }
  }
  $bodyStart = $headEnd + 4
  $contentLen = 0
  if ($headers['content-length']) { $contentLen = [int]$headers['content-length'] }
  $have = $all.Length - $bodyStart
  if ($contentLen -gt $have) {
    $need = $contentLen - $have
    $extra = New-Object byte[] $need
    $read = 0
    while ($read -lt $need) {
      $n = $stream.Read($extra, $read, $need - $read)
      if ($n -le 0) { break }
      $read += $n
    }
    $bodyBytes = New-Object byte[] ($have + $read)
    if ($have -gt 0) { [Array]::Copy($all, $bodyStart, $bodyBytes, 0, $have) }
    if ($read -gt 0) { [Array]::Copy($extra, 0, $bodyBytes, $have, $read) }
  } else {
    $bodyBytes = New-Object byte[] $contentLen
    if ($contentLen -gt 0) { [Array]::Copy($all, $bodyStart, $bodyBytes, 0, $contentLen) }
  }
  return @{
    method  = $reqLine[0].ToUpper()
    path    = ($reqLine[1] -split '\?')[0]
    query   = $(if ($reqLine[1] -match '\?(.*)$') { $matches[1] } else { '' })
    headers = $headers
    body    = [Text.Encoding]::UTF8.GetString($bodyBytes)
  }
}

$listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $Port)
$listener.Start()
Write-Host '[proxy] 就绪，按 Ctrl+C 停止' -ForegroundColor Green

while ($true) {
  $client = $listener.AcceptTcpClient()
  try {
    $stream = $client.GetStream()
    $stream.ReadTimeout = 600000
    $r = Read-Request $stream
    if (-not $r) { $client.Close(); continue }

    if ($r.method -eq 'OPTIONS') { Send-Response $stream 204 ''; $client.Close(); continue }

    $path = $r.path
    $q = @{}
    if ($r.query) { foreach ($pair in $r.query.Split('&')) { $kv = $pair.Split('='); if ($kv[0]) { $q[$kv[0]] = [Uri]::UnescapeDataString($kv[1]) } } }

    switch -Regex ($path) {
      '^/$' {
        Send-Response $stream 200 (ConvertTo-JsonSafe @{ ok = $true; service = 'ps-proxy'; model = $DefaultModel; minimax = [bool]$MmKey; endpoints = @('GET /health', 'GET /models', 'GET /debug/ark', 'GET /debug/mm', 'POST /v1/images/generations', 'POST /v1/mm/images/generations', 'POST /ai_edit') })
      }
      '^/health$' {
        Send-Response $stream 200 (ConvertTo-JsonSafe @{ ok = $true; ai = $true; apis = @('ark-gen', 'ark-edits', 'minimax'); model = $DefaultModel; minimax = [bool]$MmKey })
      }
      '^/models$' {
        $list = @(
          @{ id = 'doubao-seedream-5-0-flash-260915'; name = 'Seedream 5.0 Flash' },
          @{ id = 'doubao-seedream-5-0-pro-260628'; name = 'Seedream 5.0 Pro' },
          @{ id = 'MiniMax-H3-Image'; name = 'MiniMax H3 Image' }
        )
        Send-Response $stream 200 (ConvertTo-JsonSafe @{ data = $list; model = $DefaultModel })
      }
      '^/debug/ark$' {
        $model = if ($q['model']) { $q['model'] } else { $DefaultModel }
        try {
          $o = Invoke-Upstream ($ArkBase + '/images/generations') (ConvertTo-JsonSafe @{ model = $model; prompt = '' }) $ArkKey
          Write-Host ("[ark] debug model={0} status={1}" -f $model, $o.status)
          Send-Response $stream 200 (ConvertTo-JsonSafe @{ probeModel = $model; arkStatus = $o.status; arkBody = $o.text })
        } catch {
          Send-Response $stream 200 (ConvertTo-JsonSafe @{ probeModel = $model; networkError = "$($_.Exception.Message)" })
        }
      }
      '^/debug/mm$' {
        if (-not $MmKey) {
          Send-Response $stream 200 (ConvertTo-JsonSafe @{ ok = $false; error = '未配置 MiniMax Key（mm_key.txt 或环境变量 MM_KEY）' })
        } else {
          $model = if ($q['model']) { $q['model'] } else { 'MiniMax-H3-Image' }
          $results = @()
          foreach ($base in $MmBases) {
            $url = $base
            if ($MmGroup) { $url = $url + $(if ($url.Contains('?')) { '&' } else { '?' }) + 'GroupId=' + [Uri]::EscapeDataString($MmGroup) }
            try {
              $o = Invoke-Upstream $url (ConvertTo-JsonSafe @{ model = $model; prompt = '' }) $MmKey
              Write-Host ("[mm] debug {0} model={1} status={2}" -f $base, $model, $o.status)
              $results += @{ base = $base; status = $o.status; body = $o.text }
            } catch {
              $results += @{ base = $base; status = 0; error = "$($_.Exception.Message)" }
            }
          }
          $hit = $results | Where-Object { $_.status -and $_.status -ne 401 -and $_.status -ne 403 -and $_.status -ne 404 } | Select-Object -First 1
          if (-not $hit) { $hit = $results | Select-Object -First 1 }
          Send-Response $stream 200 (ConvertTo-JsonSafe @{ probeModel = $model; keyFrom = $MmNv.from; keyLen = $MmKey.Length; keySha8 = (& $Sha8 $MmKey); group = [bool]$MmGroup; mmStatus = $hit.status; mmBody = $hit.body; base = $hit.base; all = $results })
        }
      }
      '^/img$' {
        $u = $q['url']
        if (-not $u -or $u -notmatch '^https?://') {
          Send-Response $stream 400 (ConvertTo-JsonSafe @{ error = '缺少或非法 url 参数'; message = '缺少或非法 url 参数' })
        } else {
          try {
            $resp = $HttpClient.GetAsync($u).Result
            if (-not $resp.IsSuccessStatusCode) {
              Send-Response $stream ([int]$resp.StatusCode) (ConvertTo-JsonSafe @{ error = "图片下载失败 HTTP $([int]$resp.StatusCode)"; message = "图片下载失败" })
            } else {
              $bytes = $resp.Content.ReadAsByteArrayAsync().Result
              $ct = [string]$resp.Content.Headers.ContentType
              if (-not $ct) { $ct = 'image/jpeg' }
              Send-Bytes $stream 200 $bytes $ct
            }
          } catch {
            Send-Response $stream 502 (ConvertTo-JsonSafe @{ error = "图片中转失败：$($_.Exception.Message)"; message = '图片中转失败' })
          }
        }
      }
      '^/debug/echo$' {
        $head = if ($r.body.Length -gt 0) { $r.body.Substring(0, [Math]::Min(200, $r.body.Length)) } else { '' }
        Send-Response $stream 200 (ConvertTo-JsonSafe @{ method = $r.method; len = $r.body.Length; head = $head })
      }
      '^/v1/mm/images/generations$' {
        if (-not $MmKey) {
          Send-Response $stream 400 (ConvertTo-JsonSafe @{ error = '代理未配置 MiniMax Key：请在本目录新建 mm_key.txt 写入 Key'; message = '代理未配置 MiniMax Key：请在本目录新建 mm_key.txt 写入 Key' })
        } else {
          $bases = $MmBases
          if ($q['base']) { $bases = @($MmBases[[int]$q['base']]) }
          Write-Host ("[mm] 收到请求体 {0} 字符：{1}" -f $r.body.Length, $r.body.Substring(0, [Math]::Min(100, $r.body.Length)))
          $lastStatus = 502; $lastText = ''
          $done = $false
          foreach ($base in $bases) {
            $url = $base
            if ($MmGroup) { $url = $url + $(if ($url.Contains('?')) { '&' } else { '?' }) + 'GroupId=' + [Uri]::EscapeDataString($MmGroup) }
            try {
              $o = Invoke-Upstream $url $r.body $MmKey
              if (($o.status -eq 401 -or $o.status -eq 403 -or $o.status -eq 404) -and $bases.Count -gt 1) {
                Write-Host ("[mm] {0} HTTP {1}，换下一个候选" -f $base, $o.status) -ForegroundColor Yellow
                $lastStatus = $o.status; $lastText = $o.text; continue
              }
              Write-Host ("[mm] 命中 {0} → HTTP {1}" -f $base, $o.status)
              Send-Response $stream $o.status $o.text
              $done = $true; break
            } catch {
              $m = "MiniMax 网络失败（$base）：$($_.Exception.Message)"
              Write-Host "[mm] $m" -ForegroundColor Red
              $lastStatus = 502; $lastText = ConvertTo-JsonSafe @{ error = $m; message = $m }
            }
          }
          if (-not $done) { Send-Response $stream $lastStatus $lastText }
        }
      }
      '^/v1/(?:(pro|flash)/)?images/(?:generations|edits)$' {
        try {
          $obj = $r.body | ConvertFrom-Json
        } catch { $obj = $null }
        if (-not $obj) { Send-Response $stream 400 (ConvertTo-JsonSafe @{ error = '请求体不是合法 JSON'; message = '请求体不是合法 JSON' }); $client.Close(); continue }
        # 按命名空间锁模型：Flash / Pro 各自独立地址，不共用同一个 endpoint
        $ns = $Matches[1]
        if ($ns -eq 'pro') { $obj | Add-Member -NotePropertyName model -NotePropertyValue 'doubao-seedream-5-0-pro-260628' -Force }
        elseif ($ns -eq 'flash') { $obj | Add-Member -NotePropertyName model -NotePropertyValue 'doubao-seedream-5-0-flash-260915' -Force }
        elseif (-not $obj.model) { $obj | Add-Member -NotePropertyName model -NotePropertyValue $DefaultModel -Force }
        if (-not $obj.prompt -and $null -eq $obj.prompt) { $obj | Add-Member -NotePropertyName prompt -NotePropertyValue '' -Force }
        if (-not $obj.size) { $obj | Add-Member -NotePropertyName size -NotePropertyValue '1024x1024' -Force }
        if (-not $obj.response_format) { $obj | Add-Member -NotePropertyName response_format -NotePropertyValue 'url' -Force }
        if ($null -eq $obj.watermark) { $obj | Add-Member -NotePropertyName watermark -NotePropertyValue $false -Force }
        try {
          $body2 = ConvertTo-JsonSafe $obj
          $o = Invoke-Upstream ($ArkBase + '/images/generations') $body2 $(if ($body2 -match 'flash') { $ArkKeyFlash } else { $ArkKey })
          Log ("[ark] {0} generations model={1} → HTTP {2}" -f $(if($ns){$ns}else{'legacy'}), $obj.model, $o.status)
          Send-Response $stream $o.status $o.text
        } catch {
          $m = "方舟网络失败：$($_.Exception.Message)"
          Send-Response $stream 502 (ConvertTo-JsonSafe @{ error = $m; message = $m })
        }
      }
      '^/v1/test$' {
        # 后端跑连通性校验：前端只拿结果，不直接对外发 API（也不会把 Key 带出去）
        try { $obj = $r.body | ConvertFrom-Json } catch { $obj = $null }
        $kind = if ($obj -and $obj.kind) { [string]$obj.kind } else { 'pro' }
        if ($kind -eq 'minimax') {
          if (-not $MmKey) {
            Send-Response $stream 200 (ConvertTo-JsonSafe @{ ok = $false; kind = $kind; error = '代理目录没有 mm_key.txt（MiniMax Key）' })
          } else {
            $model = if ($obj.model) { [string]$obj.model } else { 'MiniMax-H3-Image' }
            try {
              $payload = ConvertTo-JsonSafe @{ model = $model; prompt = 'ping'; n = 1; area = '1K'; aspect_ratio = '1:1' }
              $o = Invoke-Upstream $MmBases[0] $payload $MmKey
              $ok = ($o.status -ne 401 -and $o.status -ne 403)
              Send-Response $stream 200 (ConvertTo-JsonSafe @{ ok = $ok; kind = $kind; model = $model; status = $o.status; body = $o.text.Substring(0, [Math]::Min(300, $o.text.Length)) })
            } catch {
              Send-Response $stream 200 (ConvertTo-JsonSafe @{ ok = $false; kind = $kind; model = $model; error = "$($_.Exception.Message)" })
            }
          }
        } else {
          $model = switch ($kind) {
            'flash' { 'doubao-seedream-5-0-flash-260915' }
            'pro' { 'doubao-seedream-5-0-pro-260628' }
            default { if ($obj.model) { [string]$obj.model } else { $DefaultModel } }
          }
          if (-not $ArkKey) {
            Send-Response $stream 200 (ConvertTo-JsonSafe @{ ok = $false; kind = $kind; error = '代理目录没有 ark_key.txt（方舟 Key）' })
          } else {
            try {
              # 用非法 size 探测：Key 不对 → 401；Key 正常 → 400 InvalidParameter（不产生出图费用）
              $payload = ConvertTo-JsonSafe @{ model = $model; prompt = 'ping'; size = '1x1'; response_format = 'url' }
              $o = Invoke-Upstream ($ArkBase + '/images/generations') $payload $ArkKey
              $code = ''; try { $j = $o.text | ConvertFrom-Json; $code = [string]$j.error.code } catch { }
              $ok = ($o.status -ne 401 -and $o.status -ne 403)
              Send-Response $stream 200 (ConvertTo-JsonSafe @{ ok = $ok; kind = $kind; model = $model; status = $o.status; code = $code; body = $o.text.Substring(0, [Math]::Min(300, $o.text.Length)) })
            } catch {
              Send-Response $stream 200 (ConvertTo-JsonSafe @{ ok = $false; kind = $kind; model = $model; error = "$($_.Exception.Message)" })
            }
          }
        }
      }
      '^/ai_edit$' {
        try { $obj = $r.body | ConvertFrom-Json } catch { $obj = $null }
        $img = if ($obj) { if ($obj.image) { $obj.image } else { $obj.image_url } } else { $null }
        if (-not $img) { Send-Response $stream 400 (ConvertTo-JsonSafe @{ error = '缺少 image'; ok = $false }); $client.Close(); continue }
        $note = if ($obj.note) { $obj.note } elseif ($obj.prompt) { $obj.prompt } else { $obj.task }
        $payload = @{
          model           = $(if ($obj.model) { $obj.model } else { $EditModel })
          prompt          = [string]$note
          image           = [string]$img
          size            = $(if ($obj.size) { $obj.size } else { '1024x1024' })
          response_format = 'url'
          watermark       = $false
        }
        try {
          $o = Invoke-Upstream ($ArkBase + '/images/generations') (ConvertTo-JsonSafe $payload) (KeyFor $payload.model)
          Log ("[ai_edit] model={0} key={1} → HTTP {2}" -f $payload.model, $(if ($payload.model -match 'flash') { 'flash' } else { 'pro' }), $o.status)
          $j = $null
          try { $j = $o.text | ConvertFrom-Json } catch { }
          $u = ''
          if ($j) {
            if ($j.data -and $j.data[0] -and $j.data[0].url) { $u = $j.data[0].url }
            elseif ($j.data -and $j.data[0] -and $j.data[0].b64_json) { $u = 'data:image/png;base64,' + $j.data[0].b64_json }
            elseif ($j.data -and $j.data.image_urls) { $u = $j.data.image_urls[0] }
            elseif ($j.image_urls) { $u = $j.image_urls[0] }
          }
          if ($o.status -ne 200) { Send-Response $stream $o.status $o.text }
          elseif (-not $u) { Send-Response $stream 502 (ConvertTo-JsonSafe @{ ok = $false; error = '上游无图片字段'; raw = $o.text }) }
          else { Send-Response $stream 200 (ConvertTo-JsonSafe @{ ok = $true; image = $u; url = $u }) }
        } catch {
          $m = "方舟网络失败：$($_.Exception.Message)"
          Send-Response $stream 502 (ConvertTo-JsonSafe @{ ok = $false; error = $m })
        }
      }
      default { Send-Response $stream 404 (ConvertTo-JsonSafe @{ error = 'not found'; message = 'not found' }) }
    }
  } catch {
    Write-Host ("[proxy] 处理异常：{0}" -f $_.Exception.Message) -ForegroundColor Red
    try { Send-Response $client.GetStream() 500 (ConvertTo-JsonSafe @{ error = "$($_.Exception.Message)" }) } catch { }
  } finally {
    try { $client.Close() } catch { }
  }
}
