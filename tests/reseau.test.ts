import { test } from "node:test";
import assert from "node:assert/strict";
import { privateAddress } from "../src/lib/net-guard";

test("garde-fou réseau : adresses internes refusées (audit du 23/12/2026)", () => {
  for (const ip of [
    "127.0.0.1", "10.1.2.3", "172.20.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "224.0.0.1", "255.255.255.255",
    "::1", "::", "fe80::1", "fc00::1", "fd12::1", "ff02::1",
    "::ffff:7f00:1", "::ffff:127.0.0.1", "::ffff:a9fe:a9fe", "0:0:0:0:0:ffff:7f00:1", "::ffff:0:7f00:1",
    "64:ff9b::a9fe:a9fe", "64:ff9b::8.8.8.8", "::127.0.0.1", "::8.8.8.8", "2002:7f00:1::", "2001:db8::1",
    "pas-une-ip", "1.2.3",
  ])
    assert.equal(privateAddress(ip), true, ip);
});

test("garde-fou réseau : adresses publiques acceptées", () => {
  for (const ip of ["8.8.8.8", "185.199.108.153", "2606:4700:4700::1111", "2a00:1450:4007:80b::200e", "::ffff:8.8.8.8"])
    assert.equal(privateAddress(ip), false, ip);
});
