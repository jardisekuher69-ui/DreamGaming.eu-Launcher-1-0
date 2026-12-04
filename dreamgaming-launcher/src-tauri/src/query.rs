// Dotaz na SA-MP / open.mp server (UDP protokol "SAMP"): info, hraci, pravidla, ping
use serde::Serialize;
use std::net::{Ipv4Addr, SocketAddr, ToSocketAddrs, UdpSocket};
use std::time::{Duration, Instant};

#[derive(Serialize, Clone, Default)]
pub struct ServerInfo {
    pub address: String,
    pub online: bool,
    pub password: bool,
    pub players: u16,
    pub max_players: u16,
    pub hostname: String,
    pub gamemode: String,
    pub language: String,
    pub ping: u32,
    pub rules: Vec<(String, String)>,
    pub player_list: Vec<PlayerEntry>,
}

#[derive(Serialize, Clone, Default)]
pub struct PlayerEntry {
    pub name: String,
    pub score: i32,
}

fn decode(b: &[u8]) -> String {
    // SA-MP posila texty v kodovani Windows (cestina = 1250)
    encoding_rs::WINDOWS_1250.decode(b).0.into_owned()
}

struct Reader<'a> {
    b: &'a [u8],
    p: usize,
}

impl<'a> Reader<'a> {
    fn u8(&mut self) -> Option<u8> {
        let v = *self.b.get(self.p)?;
        self.p += 1;
        Some(v)
    }
    fn u16(&mut self) -> Option<u16> {
        let s = self.b.get(self.p..self.p + 2)?;
        self.p += 2;
        Some(u16::from_le_bytes([s[0], s[1]]))
    }
    fn u32(&mut self) -> Option<u32> {
        let s = self.b.get(self.p..self.p + 4)?;
        self.p += 4;
        Some(u32::from_le_bytes([s[0], s[1], s[2], s[3]]))
    }
    fn bytes(&mut self, n: usize) -> Option<&'a [u8]> {
        let s = self.b.get(self.p..self.p + n)?;
        self.p += n;
        Some(s)
    }
}

fn resolve(address: &str) -> Result<SocketAddr, String> {
    let addr = if address.contains(':') { address.to_string() } else { format!("{}:7777", address) };
    addr.to_socket_addrs()
        .map_err(|e| format!("Adresu {} nelze najít: {}", address, e))?
        .find(|a| a.is_ipv4())
        .ok_or_else(|| format!("Adresa {} nemá IPv4", address))
}

fn packet(addr: &SocketAddr, opcode: u8) -> Vec<u8> {
    let mut p = b"SAMP".to_vec();
    let ip: Ipv4Addr = match addr.ip() {
        std::net::IpAddr::V4(v) => v,
        _ => Ipv4Addr::UNSPECIFIED,
    };
    p.extend_from_slice(&ip.octets());
    p.extend_from_slice(&addr.port().to_le_bytes());
    p.push(opcode);
    if opcode == b'p' {
        p.extend_from_slice(&[0x44, 0x47, 0x4C, 0x21]); // 4 bajty pro ping
    }
    p
}

fn ask(sock: &UdpSocket, addr: &SocketAddr, opcode: u8) -> Option<(Vec<u8>, u32)> {
    let req = packet(addr, opcode);
    for _ in 0..2 {
        let t = Instant::now();
        if sock.send_to(&req, addr).is_err() {
            return None;
        }
        let mut buf = vec![0u8; 8192];
        loop {
            match sock.recv_from(&mut buf) {
                Ok((n, from)) => {
                    if from.ip() != addr.ip() || n < 11 || &buf[0..4] != b"SAMP" || buf[10] != opcode {
                        continue;
                    }
                    let ms = t.elapsed().as_millis() as u32;
                    buf.truncate(n);
                    return Some((buf, ms));
                }
                Err(_) => break,
            }
        }
    }
    None
}

fn parse_info(r: &mut Reader, info: &mut ServerInfo) -> Option<()> {
    info.password = r.u8()? != 0;
    info.players = r.u16()?;
    info.max_players = r.u16()?;
    let n = r.u32()? as usize;
    info.hostname = decode(r.bytes(n)?);
    let n = r.u32()? as usize;
    info.gamemode = decode(r.bytes(n)?);
    let n = r.u32()? as usize;
    info.language = decode(r.bytes(n)?);
    Some(())
}

pub fn query(address: &str, details: bool) -> Result<ServerInfo, String> {
    let addr = resolve(address)?;
    let sock = UdpSocket::bind("0.0.0.0:0").map_err(|e| e.to_string())?;
    sock.set_read_timeout(Some(Duration::from_millis(1200))).map_err(|e| e.to_string())?;

    let mut info = ServerInfo { address: address.to_string(), ..Default::default() };
    let (buf, ms) = match ask(&sock, &addr, b'i') {
        Some(v) => v,
        None => return Ok(info), // offline
    };
    let mut r = Reader { b: &buf, p: 11 };
    if parse_info(&mut r, &mut info).is_none() {
        return Ok(info);
    }
    info.online = true;
    info.ping = ms;
    if let Some((_, pms)) = ask(&sock, &addr, b'p') {
        info.ping = pms;
    }

    if details {
        if let Some((buf, _)) = ask(&sock, &addr, b'r') {
            let mut r = Reader { b: &buf, p: 11 };
            if let Some(cnt) = r.u16() {
                for _ in 0..cnt {
                    let k = match r.u8().and_then(|n| r.bytes(n as usize)) { Some(v) => decode(v), None => break };
                    let v = match r.u8().and_then(|n| r.bytes(n as usize)) { Some(v) => decode(v), None => break };
                    info.rules.push((k, v));
                }
            }
        }
        // seznam hracu server posle jen do 100 hracu
        if info.players > 0 && info.players <= 100 {
            if let Some((buf, _)) = ask(&sock, &addr, b'c') {
                let mut r = Reader { b: &buf, p: 11 };
                if let Some(cnt) = r.u16() {
                    for _ in 0..cnt {
                        let name = match r.u8().and_then(|n| r.bytes(n as usize)) { Some(v) => decode(v), None => break };
                        let score = match r.u32() { Some(v) => v as i32, None => break };
                        info.player_list.push(PlayerEntry { name, score });
                    }
                }
            }
        }
    }
    Ok(info)
}
