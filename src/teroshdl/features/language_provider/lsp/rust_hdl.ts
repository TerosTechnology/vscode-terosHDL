/* ------------------------------------------------------------------------------------------
 * MIT License
 * Copyright (c) 2020 Henrik Bohlin
 * Full license text can be found in /LICENSE or at https://opensource.org/licenses/MIT.
 * ------------------------------------------------------------------------------------------ */
'use strict';
import * as fs from 'fs-extra';
import * as path from 'path';
import semver = require('semver');
import vscode = require('vscode');
import { ExtensionContext } from 'vscode';
import { Multi_project_manager } from 'colibri/project_manager/multi_project_manager';
import * as utils from '../../utils/utils';
import { checkServerRuns, findServer } from './server_check';
import { stopServerWithHost } from './server_watcher';

import {
    LanguageClient,
    LanguageClientOptions,
    ServerOptions,
    RevealOutputChannelOn,
    State
} from 'vscode-languageclient/node';
import { e_linter_general_linter_vhdl } from 'colibri/config/config_declaration';

const isWindows = process.platform === 'win32';
function getLanguageServerName(): string {
    if (isWindows) {
        return 'vhdl_ls-x86_64-pc-windows-msvc';
    }
    if (process.platform === 'darwin') {
        // There is no official release for Intel, an installed vhdl_ls is used there
        return 'vhdl_ls-aarch64-apple-darwin';
    }
    return 'vhdl_ls-x86_64-unknown-linux-musl';
}
const languageServerName = getLanguageServerName();
const languageServerBinaryName = 'vhdl_ls';
let languageServer: string;
let languageServerLibraries: string | undefined;

export class Rusthdl_lsp {
    private client: LanguageClient | undefined = undefined;
    private context: ExtensionContext;
    private languageServerDisposable;
    private manager: Multi_project_manager;
    public stop_client: boolean = false;
    private errorCounter = 0;

    constructor(context: ExtensionContext, manager: Multi_project_manager, private fileListPath: string) {
        this.context = context;
        this.manager = manager;

        this.context.subscriptions.push(
            vscode.commands.registerCommand('teroshdl.vhdlls.restart', async () => {
                if (this.client != undefined && this.client.isRunning() && this.client.state === State.Running) {
                    try {
                        await this.client.restart();
                    } catch (error) {
                        this.errorCounter++;
                        this.client.dispose();
                        this.client = undefined;
                        console.log(error);
                        if (this.errorCounter < 5) {
                            await this.run_rusthdl();
                        }
                    }
                }
            })
        );
    }

    async run_rusthdl(): Promise<boolean> {
        const languageServerDir = this.context.asAbsolutePath(path.join('server', 'vhdl_ls'));
        const current_language_server_version = this.embeddedVersion(languageServerDir);

        const bundledFolder = this.context.asAbsolutePath(
            path.join('server', 'vhdl_ls', current_language_server_version, languageServerName)
        );
        const bundledPath = path.join(bundledFolder, 'bin', languageServerBinaryName + (isWindows ? '.exe' : ''));

        const serverPath = await findServer(bundledPath, languageServerBinaryName,
            (binPath) => checkServerRuns(binPath, languageServerBinaryName));
        if (serverPath === undefined) {
            return false;
        }
        languageServer = serverPath;
        // An installed server may not have the standard libraries next to it
        languageServerLibraries = serverPath === bundledPath ? undefined : path.join(bundledFolder, 'vhdl_libraries');

        // Get language server configuration and command to start server
        let serverOptions: ServerOptions;
        serverOptions = this.getServerOptionsEmbedded();

        // Options to control the language client
        let clientOptions: LanguageClientOptions = {
            documentSelector: [{ scheme: 'file', language: 'vhdl' }],
            revealOutputChannelOn: RevealOutputChannelOn.Never
        };

        // Create the language client
        this.client = new LanguageClient('vhdlls', 'VHDL LS', serverOptions, clientOptions);

        // The server has a new process after each restart
        const client = this.client;
        client.onDidChangeState((event) => {
            // The client does not have a public way to get the process
            const serverPid = (client as any)._serverProcess?.pid;
            if (event.newState === State.Running && serverPid !== undefined) {
                stopServerWithHost(serverPid);
            }
        });

        // Start the client. This will also launch the server
        this.languageServerDisposable = await this.client.start();
        this.context.subscriptions.push(this.languageServerDisposable);

        return true;
    }

    async deactivate() {
        if (!this.client) {
            return undefined;
        }
        await this.client.stop(1000);
    }

    embeddedVersion(languageServerDir: string): string {
        try {
            return fs.readdirSync(languageServerDir).reduce((version: string, dir: string) => {
                if (semver.gt(dir, version)) {
                    return dir;
                } else {
                    return version;
                }
            }, '0.0.0');
        } catch {
            return '0.0.0';
        }
    }

    getServerOptionsEmbedded() {
        const config = utils.getConfig(this.manager);
        const linter_name = config.linter.general.linter_vhdl;
        let args: string[] = [];
        if (linter_name !== e_linter_general_linter_vhdl.none) {
            args = ['--no-lint'];
        }
        args.push('--silent');
        if (languageServerLibraries) {
            args.push('--libraries', languageServerLibraries);
        }

        let serverOptions: ServerOptions = {
            run: {
                command: languageServer,
                args: args,
                options: {
                    env: {
                        ...process.env,
                        VHDL_LS_CONFIG: this.fileListPath
                    }
                }
            },
            debug: {
                command: languageServer,
                args: args,
                options: {
                    env: {
                        ...process.env,
                        VHDL_LS_CONFIG: this.fileListPath
                    }
                }
            }
        };
        return serverOptions;
    }
}
