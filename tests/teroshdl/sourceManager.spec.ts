const showQuickPick = jest.fn();
const showInputBox = jest.fn();
const showOpenDialog = jest.fn();
const showInformationMessage = jest.fn();
const showWarningMessage = jest.fn();
const showErrorMessage = jest.fn();
const registerCommand = jest.fn();
const executeCommand = jest.fn();
const stat = jest.fn();
const vscode_window: { activeTextEditor?: unknown } = {};

jest.mock('vscode', () => ({
    window: Object.assign(vscode_window, {
        showQuickPick,
        showInputBox,
        showOpenDialog,
        showInformationMessage,
        showWarningMessage,
        showErrorMessage,
        createTreeView: jest.fn(() => ({ selection: [], dispose: jest.fn() })),
        registerFileDecorationProvider: jest.fn()
    }),
    commands: { registerCommand, executeCommand },
    workspace: { fs: { stat } },
    FileType: { File: 1, Directory: 2 },
    Uri: { file: (value: string) => ({ fsPath: value }) },
    TreeItem: class {},
    TreeItemCollapsibleState: { None: 0, Collapsed: 1 },
    EventEmitter: class {
        event = jest.fn();
        fire = jest.fn();
    }
}), { virtual: true });

import * as vscode from 'vscode';
import { GlobalConfigManager } from '../../src/colibri/config/config_manager';
import { e_project_type } from '../../src/colibri/project_manager/common';
import { Multi_project_manager } from '../../src/colibri/project_manager/multi_project_manager';
import { Project_manager } from '../../src/colibri/project_manager/project_manager';
import { ProjectEmitter } from '../../src/colibri/project_manager/projectEmitter';
import { Source_manager } from '../../src/teroshdl/features/tree_views/source/manager';

type PickItem = { label: string };

describe('Files view', () => {
    let projects: Multi_project_manager;
    let project: Project_manager;
    let view: Source_manager;

    const pick = (label: string) => showQuickPick.mockImplementationOnce(async (items: PickItem[]) => {
        const item = items.find(inst => inst.label === label);
        expect(item).toBeDefined();
        return item;
    });

    const getFiles = () => project.get_file().map(file => file.name).filter(name => name !== '');

    beforeEach(() => {
        jest.resetAllMocks();
        GlobalConfigManager.newInstance('');
        const emitter = new ProjectEmitter();
        projects = new Multi_project_manager(emitter);
        project = new Project_manager('fsm_example', '', emitter, undefined);
        view = new Source_manager({ subscriptions: [] } as unknown as vscode.ExtensionContext, projects);
    });

    afterEach(async () => {
        await project['watchers']['watcher_manager'].close();
    });

    const selectProject = () => {
        projects.add_project(project);
        projects.set_selected_project(project);
    };

    it('adds the files chosen by the user', async () => {
        selectProject();
        pick('Source');
        pick('Select files...');
        showOpenDialog.mockResolvedValueOnce([{ fsPath: '/tmp/fsm_1.vhd' }]);

        await view.add();

        expect(getFiles()).toEqual(['/tmp/fsm_1.vhd']);
    });

    it('does not ask for a library name if the first menu is closed', async () => {
        selectProject();
        showQuickPick.mockResolvedValueOnce(undefined);

        await view.add();

        expect(showInputBox).not.toHaveBeenCalled();
    });

    describe('top level', () => {
        const flush = () => new Promise(resolve => setImmediate(resolve));

        const addFiles = async (...files: string[]) => {
            pick('Source');
            pick('Select files...');
            showOpenDialog.mockResolvedValueOnce(files.map(file => ({ fsPath: file })));
            await view.add();
        };

        beforeEach(() => selectProject());

        it('uses the only source of the project', async () => {
            showInformationMessage.mockResolvedValueOnce('Use fsm_1.vhd');
            await addFiles('/tmp/fsm_1.vhd', '/tmp/readme.txt');
            await flush();
            expect(project.get_toplevel_path()).toEqual(['/tmp/fsm_1.vhd']);
        });

        it('asks for the source if there are several', async () => {
            showInformationMessage.mockImplementationOnce(async () => {
                pick('uart_tx.vhd');
                return 'Select top level';
            });
            await addFiles('/tmp/uart_rx.vhd', '/tmp/uart_tx.vhd');
            await flush();
            expect(project.get_toplevel_path()).toEqual(['/tmp/uart_tx.vhd']);
        });

        it('leaves the project as it was if the message is closed', async () => {
            await addFiles('/tmp/fsm_1.vhd');
            await flush();
            expect(showInformationMessage).toHaveBeenCalledTimes(1);
            expect(project.get_toplevel_path()).toEqual([]);
        });

        it('can be selected without using the tree', async () => {
            await addFiles('/tmp/uart_rx.vhd', '/tmp/uart_tx.vhd');
            pick('uart_rx.vhd');
            await view.select_top();
            expect(project.get_toplevel_path()).toEqual(['/tmp/uart_rx.vhd']);
        });

        it('warns if there are no files to select', async () => {
            await view.select_top();
            expect(showWarningMessage).toHaveBeenCalledWith(expect.stringContaining('has no HDL files'));
        });

        it('does not ask again if there is a top level', async () => {
            await project.add_toplevel_path('/tmp/top.vhd');
            await addFiles('/tmp/fsm_1.vhd');
            expect(showInformationMessage).not.toHaveBeenCalled();
        });

        it('does not ask if there are no HDL sources', async () => {
            await addFiles('/tmp/readme.txt');
            expect(showInformationMessage).not.toHaveBeenCalled();
        });

        it('does not ask in Quartus projects', async () => {
            jest.spyOn(project, 'getProjectType').mockReturnValue(e_project_type.QUARTUS);
            await addFiles('/tmp/fsm_1.vhd');
            expect(showInformationMessage).not.toHaveBeenCalled();
        });
    });

    describe('add from the explorer', () => {
        const uri = (path: string, scheme = 'file') => ({ fsPath: path, scheme: scheme }) as unknown as vscode.Uri;

        beforeEach(() => {
            stat.mockImplementation(async (inst: vscode.Uri) => ({ type: inst.fsPath.endsWith('/') ? 2 : 1 }));
            vscode_window.activeTextEditor = undefined;
        });

        it('is registered as a command', async () => {
            const [, callback] = registerCommand.mock.calls.find(([name]) =>
                name === 'teroshdl.view.source.add_from_explorer') as [string, (...args: unknown[]) => Promise<void>];
            selectProject();
            await callback(uri('/tmp/fsm_1.vhd'), [uri('/tmp/fsm_1.vhd')]);
            expect(getFiles()).toEqual(['/tmp/fsm_1.vhd']);
        });

        it('adds the file and tells it to the user', async () => {
            selectProject();
            await view.addFromExplorer(uri('/tmp/fsm_1.vhd'));
            expect(getFiles()).toEqual(['/tmp/fsm_1.vhd']);
            expect(project.get_file()[0].is_manual).toBe(true);
            expect(showInformationMessage).toHaveBeenCalledWith('Added 1 file to the project fsm_example.');
        });

        it('adds all the selected files', async () => {
            selectProject();
            const files = ['/tmp/a.vhd', '/tmp/b.sv', '/tmp/c.xdc'];
            await view.addFromExplorer(uri(files[0]), files.map(file => uri(file)));
            expect(getFiles()).toEqual(files);
            expect(showInformationMessage).toHaveBeenCalledWith('Added 3 files to the project fsm_example.');
        });

        it('does not add the same file twice', async () => {
            selectProject();
            await view.addFromExplorer(uri('/tmp/fsm_1.vhd'));
            showInformationMessage.mockClear();
            await view.addFromExplorer(uri('/tmp/fsm_1.vhd'));
            expect(getFiles()).toEqual(['/tmp/fsm_1.vhd']);
            expect(showWarningMessage).toHaveBeenCalledWith('Could not add fsm_1.vhd: The file is duplicated');
            expect(showInformationMessage).not.toHaveBeenCalled();
        });

        it('skips the directories of the selection', async () => {
            selectProject();
            await view.addFromExplorer(uri('/tmp/a.vhd'), [uri('/tmp/rtl/'), uri('/tmp/a.vhd')]);
            expect(getFiles()).toEqual(['/tmp/a.vhd']);
            expect(showWarningMessage).toHaveBeenCalledWith('Cannot add directory: rtl');
        });

        it('uses the active editor in the command palette', async () => {
            selectProject();
            vscode_window.activeTextEditor = { document: { uri: uri('/tmp/active.vhd') } };
            await view.addFromExplorer();
            expect(getFiles()).toEqual(['/tmp/active.vhd']);
        });

        it('warns if there is no file', async () => {
            selectProject();
            await view.addFromExplorer();
            vscode_window.activeTextEditor = { document: { uri: uri('Untitled-1', 'untitled') } };
            await view.addFromExplorer();
            expect(getFiles()).toEqual([]);
            expect(showWarningMessage).toHaveBeenCalledTimes(2);
            expect(showWarningMessage).toHaveBeenCalledWith('Select a file in the explorer first.');
        });

        it('offers to add a project if there are no projects', async () => {
            await view.addFromExplorer(uri('/tmp/fsm_1.vhd'));
            expect(showWarningMessage).toHaveBeenCalledWith('You need to add a project first.', 'Add project');
        });
    });

    it('asks for a library name', async () => {
        selectProject();
        pick('Library');
        showInputBox.mockResolvedValueOnce('lib_uart');

        await view.add();

        const libraries = project.get_project_definition().file_manager.get_by_logical_name();
        expect(libraries.map(library => library.name)).toContain('lib_uart');
    });

    it('offers to add a project if there are no projects', async () => {
        showWarningMessage.mockResolvedValueOnce('Add project');

        await view.add();
        await new Promise(resolve => setImmediate(resolve));

        expect(showQuickPick).not.toHaveBeenCalled();
        expect(executeCommand).toHaveBeenCalledWith('teroshdl.view.project.add');
    });

    it('asks to select a project if none is selected', async () => {
        projects.add_project(project);

        await view.add();

        expect(showQuickPick).not.toHaveBeenCalled();
        expect(showWarningMessage).toHaveBeenCalledWith(expect.stringContaining('Select a project'));
    });
});
