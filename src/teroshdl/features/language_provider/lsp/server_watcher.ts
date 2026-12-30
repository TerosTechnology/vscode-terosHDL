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

import { spawn } from 'child_process';

// Waits until one of the two processes finishes, and then stops the server if it is still there
const WATCH_SCRIPT = `
while kill -0 "$1" 2>/dev/null && kill -0 "$2" 2>/dev/null; do sleep "$3"; done
kill "$2" 2>/dev/null
`;

/**
 * vhdl_ls does not finish when its client dies without a shutdown, for example when the VSCode server is killed
 * in a remote machine. The extension can not do it at that moment, so a small process waits for it. It only
 * knows the PID of this server, the servers of other windows are not touched.
 *
 * @param serverPid PID of the language server.
 * @param hostPid PID of the process that owns the server.
 * @param periodSeconds Time between checks.
 */
export function stopServerWithHost(serverPid: number, hostPid: number = process.pid, periodSeconds = 5): void {
    if (process.platform === 'win32') {
        return;
    }
    const watcher = spawn(
        '/bin/sh',
        ['-c', WATCH_SCRIPT, 'teroshdl-watcher', String(hostPid), String(serverPid), String(periodSeconds)],
        { detached: true, stdio: 'ignore', cwd: '/' }
    );
    // The server works without the watcher
    watcher.on('error', () => undefined);
    watcher.unref();
}
