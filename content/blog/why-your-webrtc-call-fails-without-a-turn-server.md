---
title: "Why your WebRTC call fails without a TURN server"
description: "Direct peer-to-peer works on your network and fails for the users behind symmetric NAT or a UDP-blocking firewall. What STUN and TURN actually do, and how to test the relay path."
date: "2026-12-21"
id: 52
tags: ["Realtime voice", "WebRTC", "Product engineering"]
---

A voice feature works perfectly in the office and fails for a slice of real users, usually with no error the user can describe: it connects, then hangs on "connecting", or it connects and there is silence. Support cannot reproduce it. The team blames the microphone.

Most of the time it is not the microphone. It is that the two peers never managed a direct path, and there was no relay configured to fall back to.

## Two addresses and a hole

WebRTC tries to connect two browsers directly, and to do that each side has to learn an address the other can reach. That is what ICE does: it gathers candidate addresses, pairs them up, tests each pair, and picks the first one that works.

Two servers help, and they do different jobs.

**STUN** answers one question: "what address do you see me coming from?" The browser asks a public server, gets its public IP and port back, and puts that in a candidate. This is enough for most home networks, where the router keeps a consistent mapping.

**TURN** is a relay. When no direct path exists, both peers send their media to the TURN server, and it forwards it. It costs bandwidth because every packet goes through your server, and it is the thing that makes the feature work for the users STUN cannot help.

## Why a direct path fails

A direct connection needs a port on each side that the other side can reach. Four things break that.

**Symmetric NAT.** Some routers allocate a different public port for every destination. The address the STUN server saw is not the address the peer will see, so the candidate is useless. This is common on carrier networks and on some corporate firewalls.

**Carrier-grade NAT.** Mobile networks put many subscribers behind one address and do not forward unsolicited packets. The mapping is unpredictable, and the peer cannot reach in.

**Firewalls that block UDP.** Plenty of corporate networks allow only TCP 443 out. WebRTC prefers UDP, and a UDP-only candidate list fails completely there.

**VPNs and double NAT.** Two layers of translation, each with its own timeouts, and the mapping changes when the tunnel reconnects.

In a mixed consumer audience, somewhere between 10% and 20% of connections need a relay. That number is the reason TURN exists, and why "it works for me" is not a test.

## The configuration

```ts
const pc = new RTCPeerConnection({
  iceServers: [
    { urls: "stun:stun.example.com:3478" },
    {
      urls: [
        "turn:turn.example.com:3478?transport=udp",
        "turn:turn.example.com:3478?transport=tcp",
        "turns:turn.example.com:443?transport=tcp",
      ],
      username: turnUser,
      credential: turnCredential,
    },
  ],
  iceTransportPolicy: "all", // "relay" for testing only
});
```

Three details in that block are worth more than they look.

**Give TURN both UDP and TCP, and a TLS listener on 443.** The `turns:` entry on port 443 is what gets through a firewall that only allows HTTPS. It is slower than UDP, and for a user who otherwise cannot connect at all, slower is fine.

**Do not ship long-lived credentials.** The standard pattern is a shared secret: the server issues a username with an expiry and an HMAC of it, and the TURN server validates without a database lookup. Credentials baked into a client are public the day they ship.

**`iceTransportPolicy: "relay"` is a test switch, not a product setting.** It forces every connection through TURN, which is how you prove the relay works. Leaving it on means paying for relayed media for every user.

## Test the relay, not the happy path

The default test is a laptop on office Wi-Fi calling another laptop on office Wi-Fi, which is the one case that always works. Three tests that actually find the failure:

1. **Relay-only.** Set `iceTransportPolicy: "relay"` and connect. If it fails, TURN is misconfigured, and the rest of the debugging is inside your own infrastructure.
2. **Phone on cellular.** A real handset on mobile data, not on Wi-Fi. This is where symmetric NAT and carrier-grade NAT show up.
3. **UDP blocked.** On a network that only allows TCP 443, or with a firewall rule that drops outbound UDP, confirm the `turns:` candidate connects.

Then look at what the browser actually gathered. `pc.onicecandidate` gives you every candidate with its type: `host`, `srflx`, `relay`. If you never see `relay`, TURN is not being used at all, usually because the URL is wrong, the credentials are rejected, or the server's public IP is not configured.

On the server side, the classic misconfigurations are a TURN server behind NAT without an external IP set, a firewall that opens the listening port but not the relay port range, and a TLS certificate that does not match the `turns:` hostname. All three fail silently from the client's point of view.

## What it costs

Relayed media is your bandwidth, both directions, for the duration of the call. At 40kbps opus, a minute of relayed audio is around 600KB in total, so it is cheap per call and adds up at scale. Two things keep it manageable: only relay the connections that need it, and use TURN for signalling-adjacent work only when you have to.

The number to watch is the relay ratio, the share of connections that end up using a relay. If it is 5%, you are paying for the users who need it. If it is 80%, something is wrong with your STUN configuration or your candidate gathering, and you are paying for everyone.

## What I would tell someone starting today

1. **STUN is not enough.** Budget for TURN from the start; it is not an optimisation, it is the path for a fifth of your users.
2. **Expose TURN on UDP, TCP and TLS 443.** One blocked protocol should not end the call.
3. **Use expiring credentials.** A static TURN password in a client is a public relay.
4. **Test relay-only, on cellular, and on UDP-blocked networks.** The office is the one place that proves nothing.
5. **Log the candidate types and the relay ratio.** They tell you whether the fallback works before a user tells you it does not.

A call that connects for you and not for a fifth of your users is not a network mystery. It is a missing relay, and once it is there, the "microphone problem" disappears.
