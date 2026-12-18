import {describe, it, expect, beforeEach, afterEach} from 'vitest';
import {execFileSync} from 'child_process';
import {copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'fs';
import {tmpdir} from 'os';
import path from 'path';

// โหมดปิดปรับปรุง (docs/ops/maintenance-mode.md) — prod อยู่หลัง Cloudflare:
// (1) BYPASS_IP ต้องเทียบ IP จริงของผู้ใช้ (CF-Connecting-IP เฉพาะเมื่อ peer เป็น Cloudflare) ไม่ใช่ IP ของ Cloudflare และปลอม header ไม่ได้
// (2) `make maintenance-on` ซ้ำขณะปิดอยู่ ห้ามทับ deploy/Caddyfile.live ด้วย config ปิดปรับปรุง ไม่งั้น maintenance-off เปิดแอปไม่ได้
const repo = path.resolve(__dirname, '..');
const read = (file: string) => readFileSync(path.join(repo, file), 'utf8');
const stripComments = (text: string) => text.split('\n').filter((line) => !line.trim().startsWith('#')).join('\n');
const globalBlock = (text: string) => stripComments(text).match(/^\{\n[\s\S]*?\n\}\n/)?.[0];

describe('Maintenance Caddyfile client ip', () => {
    const maintenance = stripComments(read('deploy/Caddyfile.maintenance'));

    it('trusts the same Cloudflare-only proxies and CF-Connecting-IP as the live Caddyfile', () => {
        const live = globalBlock(read('deploy/Caddyfile'));
        expect(live).toMatch(/trusted_proxies\s+static\s/);
        expect(globalBlock(read('deploy/Caddyfile.maintenance'))).toBe(live);
    });

    it('matches the bypass on the resolved client ip, never the peer ip or a raw header', () => {
        expect(maintenance).toMatch(/@bypass\s+client_ip\s+192\.0\.2\.1\b/);
        expect(maintenance).not.toMatch(/remote_ip/);
        // header matcher บน CF-Connecting-IP/X-Forwarded-For = ใครก็ส่ง header ปลอมตรงมาที่ origin ได้
        expect(maintenance).not.toMatch(/@bypass\s+header\b/);
    });
});

describe('make maintenance-on / maintenance-off', () => {
    let dir: string;
    const normal = read('deploy/Caddyfile');
    const make = (target: string, bypassIp?: string) =>
        execFileSync('make', ['--no-print-directory', '-f', path.join(dir, 'Makefile'), target,
            // ไม่มี docker ใน test — validate = cat (ผ่านเสมอ), reload = ไม่ทำอะไร
            'COMPOSE=true', 'CADDY_VALIDATE=cat', 'CADDY_RELOAD=true', ...(bypassIp ? [`BYPASS_IP=${bypassIp}`] : [])],
        {cwd: dir, encoding: 'utf8', stdio: 'pipe'});
    const file = (name: string) => readFileSync(path.join(dir, name), 'utf8');

    beforeEach(() => {
        dir = mkdtempSync(path.join(tmpdir(), 'maint-'));
        mkdirSync(path.join(dir, 'deploy/cron'), {recursive: true});
        copyFileSync(path.join(repo, 'deploy/Makefile'), path.join(dir, 'Makefile'));
        for (const f of ['deploy/Caddyfile', 'deploy/Caddyfile.maintenance', 'deploy/check-image-tag.sh']) {
            copyFileSync(path.join(repo, f), path.join(dir, f));
        }
        for (const f of ['docker-compose.yml', 'deploy/cron/crontab', 'deploy/cron/entrypoint.sh', 'deploy/cron/run-job.sh']) {
            writeFileSync(path.join(dir, f), '');
        }
        writeFileSync(path.join(dir, '.env'), 'IMAGE=ghcr.io/yondaimae/codenormal-dorm:0.7.0\nDOMAIN=example.invalid\n');
    });
    afterEach(() => rmSync(dir, {recursive: true, force: true}));

    it('saves the live config only when switching from the normal Caddyfile', () => {
        make('maintenance-on', '203.0.113.7');
        expect(file('deploy/Caddyfile.live')).toBe(normal);
        expect(file('deploy/Caddyfile')).toContain('client_ip 203.0.113.7');
        expect(existsSync(path.join(dir, 'MAINTENANCE'))).toBe(true);
    });

    it('running maintenance-on again while on keeps Caddyfile.live as the normal config', () => {
        make('maintenance-on');
        make('maintenance-on', '2001:db8::1');
        expect(file('deploy/Caddyfile.live')).toBe(normal);
        expect(file('deploy/Caddyfile.live')).not.toContain('MAINTENANCE-MODE');
        expect(file('deploy/Caddyfile')).toContain('client_ip 2001:db8::1');
    });

    it('maintenance-off after a repeated maintenance-on restores the normal Caddyfile', () => {
        make('maintenance-on');
        make('maintenance-on', '203.0.113.7');
        make('maintenance-off');
        expect(file('deploy/Caddyfile')).toBe(normal);
        expect(existsSync(path.join(dir, 'MAINTENANCE'))).toBe(false);
    });
});
