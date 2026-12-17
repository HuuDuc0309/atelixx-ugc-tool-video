$c = New-Object System.Net.Sockets.TcpClient
try {
  $c.Connect('127.0.0.1', 6379)
  $s = $c.GetStream()
  $s.ReadTimeout = 3000
  "connected remote: " + $c.Client.RemoteEndPoint
  "local: " + $c.Client.LocalEndPoint
  $b = [System.Text.Encoding]::ASCII.GetBytes("PING`r`n")
  $s.Write($b, 0, $b.Length)
  $s.Flush()
  $sb = New-Object System.Text.StringBuilder
  $buf = New-Object byte[] 64
  try {
    while ($true) {
      $n = $s.Read($buf, 0, 64)
      if ($n -le 0) { break }
      [void]$sb.Append([System.Text.Encoding]::ASCII.GetString($buf, 0, $n))
      if ($sb.ToString() -like "*PONG*") { break }
    }
    "REDIS: [" + $sb.ToString() + "]"
  } catch [System.IO.IOException] {
    "read failed after " + $sb.Length + " bytes: " + $_.Exception.Message
  }
} catch {
  "ERR: " + $_.Exception.Message
} finally {
  $c.Close()
}
