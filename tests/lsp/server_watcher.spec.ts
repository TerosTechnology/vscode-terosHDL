// Copyright 2026 Carlos Alberto Ruiz Naranjo
//
// This file is part of TerosHDL
//
// Colibri is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.
//
// Colibri is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU General Public License for more details.
//
// You should have received a copy of the GNU General Public License
// along with TerosHDL.  If not, see <https://www.gnu.org/licenses/>.

import { ChildProcess, spawn } from 'child_process';
import { stopServerWithHost } from '../../src/teroshdl/features/language_provider/lsp/server_watcher';

const PERIOD = 0.1;

function wait(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function finished(child: ChildProcess): Promise<void> {
    return new Promise((resolve) => child.once('exit', () => resolve()));
}

function is_alive(child: ChildProcess): boolean {
    return child.exitCode === null && child.signalCode === null;
}

(process.platform === 'win32' ? describe.skip : describe)('stopServerWithHost', () => {
    let children: ChildProcess[];

    function start(): ChildProcess {
        const child = spawn('sleep', ['30'], { stdio: 'ignore' });
        children.push(child);
        return child;
    }

    beforeEach(() => {
        children = [];
    });

    afterEach(() => children.forEach((child) => child.kill('SIGKILL')));

    it('stops the server when the host dies', async () => {
        const [host, server] = [start(), start()];
        stopServerWithHost(server.pid!, host.pid!, PERIOD);

        const server_finished = finished(server);
        host.kill('SIGKILL');
        await server_finished;
        expect(server.signalCode).toBe('SIGTERM');
    });

    it('does not touch the server while the host is alive', async () => {
        const [host, server] = [start(), start()];
        stopServerWithHost(server.pid!, host.pid!, PERIOD);

        await wait(600);
        expect(is_alive(server)).toBe(true);
    });

    it('does not touch the servers of other windows', async () => {
        const [host, server, other_host, other_server] = [start(), start(), start(), start()];
        stopServerWithHost(server.pid!, host.pid!, PERIOD);
        stopServerWithHost(other_server.pid!, other_host.pid!, PERIOD);

        const server_finished = finished(server);
        host.kill('SIGKILL');
        await server_finished;
        await wait(300);
        expect(is_alive(other_server)).toBe(true);
        expect(is_alive(other_host)).toBe(true);
    });

    it('does not touch the host when the server finishes', async () => {
        const [host, server] = [start(), start()];
        stopServerWithHost(server.pid!, host.pid!, PERIOD);

        server.kill('SIGKILL');
        await wait(600);
        expect(is_alive(host)).toBe(true);
    });
});
