import { execFile } from 'child_process';
import * as path from 'path';
import { p_result, TIMEOUTMSG } from 'colibri/process/common';
import * as file_utils from 'colibri/utils/file_utils';
import { t_openfpgaloader_config } from './utils';

export function getBinary(config: t_openfpgaloader_config): string {
    const installationPath = config.installation_path?.trim() ?? '';
    if (installationPath !== '') {
        const fullPath = path.join(installationPath, 'openFPGALoader');
        if (file_utils.check_if_path_exist(fullPath)) {
            return fullPath;
        }
        const exePath = `${fullPath}.exe`;
        if (file_utils.check_if_path_exist(exePath)) {
            return exePath;
        }
    }
    return 'openFPGALoader';
}

/**
 * Runs openFPGALoader and waits for it to finish.
 * The arguments are passed directly to the binary (no shell), so they don't
 * need any quoting and behave the same on Linux, macOS and Windows.
 */
export function executeCommandWait(
    config: t_openfpgaloader_config,
    args: string[],
    cwd: string,
    timeoutSeconds?: number
): Promise<p_result> {
    const binary = getBinary(config);
    const command = [binary, ...args].join(' ');
    const timeout = timeoutSeconds !== undefined && timeoutSeconds > 0 ? timeoutSeconds * 1000 : 0;

    return new Promise((resolve) => {
        execFile(binary, args, { cwd, timeout, maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
            if (error && error.killed && timeout > 0) {
                resolve({ command, stdout: '', stderr: TIMEOUTMSG, return_value: -1, successful: false });
                return;
            }

            // ENOENT and friends: the binary could not be started at all
            const spawnError = error && typeof error.code === 'string' ? `${error.message}\n` : '';

            resolve({
                command,
                stdout: String(stdout).trim(),
                stderr: `${spawnError}${String(stderr)}`.trim(),
                return_value: error ? (typeof error.code === 'number' ? error.code : -1) : 0,
                successful: !error
            });
        });
    });
}
