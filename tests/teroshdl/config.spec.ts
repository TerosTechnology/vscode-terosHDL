const registerCommand = jest.fn();
const postMessage = jest.fn();
const dispose = jest.fn();
let sendFromPage: (message: unknown) => Promise<void>;

jest.mock('vscode', () => ({
    window: {
        showInformationMessage: jest.fn(),
        createWebviewPanel: () => ({
            onDidDispose: jest.fn(),
            dispose,
            webview: {
                asWebviewUri: (uri: unknown) => uri,
                onDidReceiveMessage: (callback: typeof sendFromPage) => { sendFromPage = callback; },
                postMessage
            }
        })
    },
    commands: { registerCommand, executeCommand: jest.fn() },
    ViewColumn: { One: 1 },
    Uri: { joinPath: (...parts: unknown[]) => parts.join('/') }
}), { virtual: true });

import { GlobalConfigManager } from '../../src/colibri/config/config_manager';
import { get_default_config } from '../../src/colibri/config/config_declaration';
import { Multi_project_manager } from '../../src/colibri/project_manager/multi_project_manager';
import { ProjectEmitter, e_event } from '../../src/colibri/project_manager/projectEmitter';
import { Config_manager } from '../../src/teroshdl/features/config';

describe('Settings page', () => {
    const verifySetup = jest.fn();
    const listener = jest.fn();

    beforeEach(async () => {
        jest.clearAllMocks();
        // A setup check that never finishes
        verifySetup.mockReturnValue(new Promise(() => undefined));
        jest.spyOn(GlobalConfigManager.newInstance(''), 'save').mockImplementation(() => undefined);

        const emitter = new ProjectEmitter();
        emitter.enable();
        emitter.addProjectListener(listener);
        new Config_manager({ subscriptions: [], extensionUri: '' } as any, new Multi_project_manager(emitter),
            emitter, { verifySetup } as any);
        const open = registerCommand.mock.calls.find(([name]) => name === 'teroshdl.configuration.global')[1];
        await open();
    });

    it.each(['set_config', 'set_config_and_close'])('should apply the settings before checking the setup: %s',
        async (command) => {
            const config = get_default_config();
            config.linter.vhdlls.libraries = [{ name: 'UNISIM', path: '/opt/unisim.vhd' }];

            sendFromPage({ command, config });
            await new Promise((resolve) => setImmediate(resolve));

            expect(GlobalConfigManager.getInstance().get_config().linter.vhdlls.libraries)
                .toEqual(config.linter.vhdlls.libraries);
            expect(listener).toHaveBeenCalledWith('', e_event.SAVE_SETTINGS);
            expect(verifySetup).toHaveBeenCalledTimes(1);
            expect(dispose).toHaveBeenCalledTimes(command === 'set_config_and_close' ? 1 : 0);
        });
});
