$c = New-Object System.Net.Sockets.TcpClient
try {
  $c.Connect('127.0.0.1', 6379)
  $s = $c.GetStream()
  $s.ReadTimeout = 3000
  $ping = [System.Text.Encoding]::ASCII.GetBytes("PING`r`n")
  "sent bytes: " + $ping.Length
  $s.Write($ping, 0, $ping.Length)
  $s.Flush()
  "write ok, isDataAvailable after flush: " + $s.DataAvailable
  Start-Sleep -Milliseconds 500
  "after 500ms: " + $s.DataAvailable
  $buf = New-Object byte[] 64
  try {
    $n = $s.Read($buf, 0, 64)
    "read " + $n + " bytes: [" + [System.Text.Encoding]::ASCII.GetString($buf, 0, $n) + "]"
  } catch [System.IO.IOException] {
    "IO: " + $_.Exception.Message
  }
} catch {
  "ERR: " + $_.Exception.Message
} finally {
  $c.Close()
}
