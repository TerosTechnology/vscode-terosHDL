const showQuickPick = jest.fn();
const showInputBox = jest.fn();
const showInformationMessage = jest.fn();
const showErrorMessage = jest.fn();
const executeCommand = jest.fn();

jest.mock('vscode', () => ({
    window: {
        showQuickPick,
        showInputBox,
        showInformationMessage,
        showErrorMessage,
        registerFileDecorationProvider: jest.fn(),
        registerTreeDataProvider: jest.fn()
    },
    commands: { registerCommand: jest.fn(), executeCommand },
    workspace: {},
    Uri: {
        parse: (value: string) => ({ fsPath: value }),
        file: (value: string) => ({ fsPath: value })
    },
    ThemeColor: class {},
    TreeItem: class {},
    TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
    EventEmitter: class {
        event = jest.fn();
        fire = jest.fn();
    }
}), { virtual: true });

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import { GlobalConfigManager } from '../../src/colibri/config/config_manager';
import { Multi_project_manager } from '../../src/colibri/project_manager/multi_project_manager';
import { Project_manager } from '../../src/colibri/project_manager/project_manager';
import { ProjectEmitter } from '../../src/colibri/project_manager/projectEmitter';
import { Project_manager as Project_view } from '../../src/teroshdl/features/tree_views/project/manager';
import { Run_output_manager } from '../../src/teroshdl/features/tree_views/run_output';

type PickItem = { label: string };

describe('Projects view', () => {
    let projects: Multi_project_manager;
    let view: Project_view;
    let storagePath: string;

    const createGenericProject = async (name: string) => {
        showQuickPick.mockImplementationOnce(async (items: PickItem[]) =>
            items.find(item => item.label === 'Create an empty Generic project')
        );
        showInputBox.mockResolvedValueOnce(name);
        await view.add_project(undefined as any);
    };

    beforeEach(() => {
        jest.clearAllMocks();
        storagePath = fs.mkdtempSync(path.join(os.tmpdir(), 'teroshdl-projects-'));
        GlobalConfigManager.newInstance('');
        const emitter = new ProjectEmitter();
        projects = new Multi_project_manager(emitter);
        view = new Project_view(
            { subscriptions: [], storageUri: { fsPath: storagePath } } as unknown as vscode.ExtensionContext,
            projects,
            emitter,
            { clear: jest.fn() } as unknown as Run_output_manager
        );
    });

    afterEach(async () => {
        for (const project of projects.get_projects()) {
            await (project as Project_manager)['watchers']['watcher_manager'].close();
        }
        fs.rmSync(storagePath, { recursive: true, force: true });
    });

    it('selects the new project, even if there was another one selected', async () => {
        await createGenericProject('first');
        expect(projects.get_selected_project().get_name()).toBe('first');

        await createGenericProject('second');
        expect(projects.get_selected_project().get_name()).toBe('second');
    });

    it('opens the add sources menu from the message', async () => {
        showInformationMessage.mockResolvedValueOnce('Add sources');
        await createGenericProject('fsm_example');
        await new Promise(resolve => setImmediate(resolve));
        expect(executeCommand).toHaveBeenCalledWith('teroshdl.view.source.add');
    });

    it('does nothing if the message is closed', async () => {
        await createGenericProject('fsm_example');
        await new Promise(resolve => setImmediate(resolve));
        expect(executeCommand).not.toHaveBeenCalled();
    });

    it('shows an error if the project can not be created', async () => {
        await createGenericProject('fsm_example');
        await createGenericProject('fsm_example');
        expect(projects.get_projects()).toHaveLength(1);
        expect(showErrorMessage).toHaveBeenCalledWith(expect.stringContaining('already exists'));
    });

    it('checks the project name while the user writes it', async () => {
        await createGenericProject('fsm_example');
        const { validateInput } = showInputBox.mock.calls[0][0];
        expect(validateInput('fsm_example')).toContain('already exists');
        expect(validateInput('uart')).toBeUndefined();
    });
});
