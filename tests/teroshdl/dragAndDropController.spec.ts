const showWarningMessage = jest.fn();
const showErrorMessage = jest.fn();
const showInformationMessage = jest.fn();
const stat = jest.fn();
const createTreeView = jest.fn(() => ({ selection: [] as unknown[], dispose: jest.fn() }));
const registerCommand = jest.fn();

jest.mock('vscode', () => ({
    window: {
        showWarningMessage,
        showErrorMessage,
        showInformationMessage,
        createTreeView,
        registerFileDecorationProvider: jest.fn()
    },
    commands: { registerCommand },
    workspace: {
        fs: { stat }
    },
    Uri: {
        parse: (value: string) => {
            const uri = new URL(value);
            return {
                scheme: uri.protocol.slice(0, -1),
                fsPath: decodeURIComponent(uri.pathname)
            };
        },
        file: (value: string) => ({ fsPath: value, scheme: 'file' })
    },
    FileType: {
        File: 1,
        Directory: 2
    },
    TreeItem: class {},
    TreeItemCollapsibleState: {
        None: 0,
        Collapsed: 1
    },
    EventEmitter: class {
        event = jest.fn();
        fire = jest.fn();
    },
    DataTransferItem: class {
        constructor(private readonly value: string) {}

        async asString(): Promise<string> {
            return this.value;
        }
    }
}), { virtual: true });

import * as vscode from 'vscode';
import { LANGUAGE, VHDL_LANG_VERSION } from '../../src/colibri/common/general';
import { GlobalConfigManager } from '../../src/colibri/config/config_manager';
import {
    e_project_type,
    e_source_type,
    t_file
} from '../../src/colibri/project_manager/common';
import { Multi_project_manager } from '../../src/colibri/project_manager/multi_project_manager';
import { Project_manager } from '../../src/colibri/project_manager/project_manager';
import { ProjectEmitter } from '../../src/colibri/project_manager/projectEmitter';
import { SourceDragAndDropController } from '../../src/teroshdl/features/tree_views/source/dragAndDropController';
import { Source_tree_element } from '../../src/teroshdl/features/tree_views/source/element';
import { Source_manager } from '../../src/teroshdl/features/tree_views/source/manager';

const INTERNAL_MIME_TYPE = 'application/vnd.code.tree.teroshdl-view-source';

describe('SourceDragAndDropController', () => {
    let project: Project_manager;
    let controller: SourceDragAndDropController;

    const createFile = (name: string, logical_name: string): t_file => ({
        name,
        is_include_file: false,
        include_path: '',
        logical_name,
        is_manual: true,
        file_type: LANGUAGE.VHDL,
        file_version: VHDL_LANG_VERSION.v2008,
        source_type: e_source_type.NONE
    });

    const target = (
        contextValue: 'library' | 'source',
        name: string,
        logicalName: string
    ): Source_tree_element => ({
        contextValue,
        get_name: () => name,
        get_logical_name: () => logicalName
    } as Source_tree_element);

    const transfer = (mimeType: string, content: string) => ({
        get: (requestedType: string) => requestedType === mimeType
            ? { asString: async () => content }
            : undefined
    } as unknown as vscode.DataTransfer);

    const drop = (
        destination: Source_tree_element | undefined,
        mimeType: string,
        content: string
    ) => controller.handleDrop(
        destination,
        transfer(mimeType, content),
        {} as vscode.CancellationToken
    );

    const addFiles = async (...files: t_file[]) => {
        for (const file of files) {
            const result = await project.add_file(file);
            expect(result.successful).toBe(true);
        }
    };

    const getFiles = () => project.get_file()
        .filter(file => file.name !== '')
        .map(file => ({
            name: file.name,
            logical_name: file.logical_name,
            is_manual: file.is_manual,
            origins: file.origins
        }));

    beforeEach(() => {
        jest.clearAllMocks();
        stat.mockResolvedValue({ type: vscode.FileType.File } as vscode.FileStat);
        GlobalConfigManager.newInstance('');
        const emitter = new ProjectEmitter();
        project = new Project_manager('drag-test', '', emitter, undefined);
        const projects = new Multi_project_manager(emitter);
        projects.add_project(project);
        projects.set_selected_project(project);
        controller = new SourceDragAndDropController(projects);
    });

    afterEach(async () => {
        await project['watchers']['watcher_manager'].close();
        jest.restoreAllMocks();
    });

    it('adds an external file to the dropped library as manual', async () => {
        const filePath = '/tmp/external.vhd';
        await drop(target('library', 'work', 'work'), 'text/uri-list', `file://${filePath}`);

        expect(getFiles()).toEqual([expect.objectContaining({
            name: filePath,
            logical_name: 'work',
            is_manual: true
        })]);
    });

    it('adds an external file to the library of its file target', async () => {
        await addFiles(createFile('/tmp/target.vhd', 'target-library'));
        const filePath = '/tmp/external.vhd';
        await drop(target('source', '/tmp/target.vhd', 'target-library'), 'text/uri-list', `file://${filePath}`);

        expect(getFiles().map(file => [file.name, file.logical_name])).toEqual([
            ['/tmp/target.vhd', 'target-library'],
            [filePath, 'target-library']
        ]);
    });

    it('adds an external file dropped into empty space to the root library', async () => {
        const filePath = '/tmp/root.vhd';
        await drop(undefined, 'text/uri-list', `file://${filePath}`);

        expect(getFiles()).toEqual([expect.objectContaining({
            name: filePath,
            logical_name: '',
            is_manual: true
        })]);
    });

    it('does not move an internal selection dropped into empty space', async () => {
        await addFiles(
            createFile('/tmp/root.vhd', ''),
            createFile('/tmp/moved.vhd', 'work')
        );
        const before = getFiles();

        await drop(
            undefined,
            INTERNAL_MIME_TYPE,
            JSON.stringify([{ name: '/tmp/moved.vhd', logical_name: 'work' }])
        );

        expect(getFiles()).toEqual(before);
    });

    it('deletes all selected sources from the source tree command', async () => {
        await addFiles(
            createFile('/tmp/first.vhd', 'work'),
            createFile('/tmp/second.vhd', 'work')
        );
        const projects = new Multi_project_manager(new ProjectEmitter());
        projects.add_project(project);
        projects.set_selected_project(project);
        const sourceManager = new Source_manager(
            { subscriptions: [] } as unknown as vscode.ExtensionContext,
            projects
        );
        const first = target('source', '/tmp/first.vhd', 'work');
        const second = target('source', '/tmp/second.vhd', 'work');
        const deleteSourceCommand = registerCommand.mock.calls.find(([name]) =>
            name === 'teroshdl.view.source.delete_source'
        )?.[1] as (item: Source_tree_element, selectedItems?: Source_tree_element[]) => Promise<void>;

        await deleteSourceCommand(first, [first, second]);

        expect(getFiles()).toEqual([]);
    });

    it('deletes all selected libraries from the source tree command', async () => {
        await addFiles(
            createFile('/tmp/first.vhd', 'first-library'),
            createFile('/tmp/second.vhd', 'second-library')
        );
        const projects = new Multi_project_manager(new ProjectEmitter());
        projects.add_project(project);
        projects.set_selected_project(project);
        new Source_manager(
            { subscriptions: [] } as unknown as vscode.ExtensionContext,
            projects
        );
        const first = target('library', 'first-library', 'first-library');
        const second = target('library', 'second-library', 'second-library');
        const deleteLibraryCommand = registerCommand.mock.calls.find(([name]) =>
            name === 'teroshdl.view.source.delete_library'
        )?.[1] as (item: Source_tree_element, selectedItems?: Source_tree_element[]) => Promise<void>;

        await deleteLibraryCommand(first, [first, second]);

        expect(getFiles()).toEqual([]);
    });

    it('warns and skips an external directory', async () => {
        stat.mockResolvedValue({ type: vscode.FileType.Directory } as vscode.FileStat);

        await drop(undefined, 'text/uri-list', 'file:///tmp/source-directory');

        expect(showWarningMessage).toHaveBeenCalledWith('Cannot add directory: source-directory');
        expect(getFiles()).toEqual([]);
    });

    it('ignores external URIs that are not file URIs', async () => {
        await drop(undefined, 'text/uri-list', 'https://example.com/source.vhd');

        expect(stat).not.toHaveBeenCalled();
        expect(getFiles()).toEqual([]);
        expect(showErrorMessage).not.toHaveBeenCalled();
    });

    it('moves an internal file before its target in the same library', async () => {
        await addFiles(
            createFile('/tmp/a.vhd', 'work'),
            createFile('/tmp/b.vhd', 'work'),
            createFile('/tmp/c.vhd', 'work')
        );

        await drop(
            target('source', '/tmp/b.vhd', 'work'),
            INTERNAL_MIME_TYPE,
            JSON.stringify([{ name: '/tmp/a.vhd', logical_name: 'work' }])
        );

        expect(project.get_project_definition().file_manager.get_by_logical_name()[0]
            .file_list.map(file => file.name)).toEqual(['/tmp/a.vhd', '/tmp/b.vhd', '/tmp/c.vhd']);
    });

    it('inserts a dropped file before the last file in its library', async () => {
        await addFiles(
            createFile('/tmp/a.vhd', 'work'),
            createFile('/tmp/b.vhd', 'work'),
            createFile('/tmp/c.vhd', 'work')
        );

        await drop(
            target('source', '/tmp/c.vhd', 'work'),
            INTERNAL_MIME_TYPE,
            JSON.stringify([{ name: '/tmp/a.vhd', logical_name: 'work' }])
        );

        expect(project.get_project_definition().file_manager.get_by_logical_name()[0]
            .file_list.map(file => file.name)).toEqual(['/tmp/b.vhd', '/tmp/a.vhd', '/tmp/c.vhd']);
    });

    it('moves multiple files to another library in visual order and appends them', async () => {
        await addFiles(
            createFile('/tmp/a.vhd', 'work'),
            createFile('/tmp/b.vhd', 'work'),
            createFile('/tmp/c.vhd', 'target')
        );

        await drop(
            target('library', 'target', 'target'),
            INTERNAL_MIME_TYPE,
            JSON.stringify([
                { name: '/tmp/b.vhd', logical_name: 'work' },
                { name: '/tmp/a.vhd', logical_name: 'work' }
            ])
        );

        expect(project.get_project_definition().file_manager.get_by_logical_name()
            .find(library => library.name === 'target')?.file_list.map(file => file.name))
            .toEqual(['/tmp/c.vhd', '/tmp/a.vhd', '/tmp/b.vhd']);
        expect(project.get_file().filter(file => file.name !== '')
            .map(file => [file.name, file.logical_name])).toEqual([
            ['/tmp/a.vhd', 'target'],
            ['/tmp/b.vhd', 'target'],
            ['/tmp/c.vhd', 'target']
        ]);
    });

    it('does nothing when the selected files include the drop target', async () => {
        await addFiles(
            createFile('/tmp/a.vhd', 'work'),
            createFile('/tmp/b.vhd', 'work')
        );
        const before = getFiles();

        await drop(
            target('source', '/tmp/a.vhd', 'work'),
            INTERNAL_MIME_TYPE,
            JSON.stringify([{ name: '/tmp/a.vhd', logical_name: 'work' }])
        );

        expect(getFiles()).toEqual(before);
    });

    it.each([
        '{invalid json',
        JSON.stringify({ name: '/tmp/a.vhd', logical_name: 'work' }),
        JSON.stringify([{ name: '/tmp/a.vhd' }]),
        JSON.stringify([{ logical_name: 'work' }])
    ])('does not change project state for malformed internal payloads', async payload => {
        await addFiles(createFile('/tmp/a.vhd', 'work'));
        const before = getFiles();

        await drop(target('library', 'other', 'other'), INTERNAL_MIME_TYPE, payload);

        expect(getFiles()).toEqual(before);
    });

    it('blocks both internal and external drops for Quartus projects', async () => {
        jest.spyOn(project, 'getProjectType').mockReturnValue(e_project_type.QUARTUS);
        const dataTransfer = {
            get: jest.fn()
        } as unknown as vscode.DataTransfer;

        await controller.handleDrop(undefined, dataTransfer, {} as vscode.CancellationToken);
        await controller.handleDrop(
            undefined,
            transfer('text/uri-list', 'file:///tmp/external.vhd'),
            {} as vscode.CancellationToken
        );

        expect(showWarningMessage).toHaveBeenCalledWith(
            'Drag and drop is not supported for Quartus projects.'
        );
        expect(showWarningMessage).toHaveBeenCalledTimes(2);
        expect(dataTransfer.get).not.toHaveBeenCalled();
        expect(stat).not.toHaveBeenCalled();
        expect(getFiles()).toEqual([]);
    });

    it('rejects same-named files from different libraries when moving them together', async () => {
        await addFiles(
            createFile('/tmp/shared.vhd', 'library-a'),
            createFile('/tmp/shared.vhd', 'library-b')
        );
        const before = getFiles();

        await drop(
            target('library', 'target', 'target'),
            INTERNAL_MIME_TYPE,
            JSON.stringify([
                { name: '/tmp/shared.vhd', logical_name: 'library-a' },
                { name: '/tmp/shared.vhd', logical_name: 'library-b' }
            ])
        );

        expect(showErrorMessage).toHaveBeenCalledWith(
            'The selection contains the same file from different libraries'
        );
        expect(getFiles()).toEqual(before);
    });

    it('rejects duplicate file selections within a library', async () => {
        await addFiles(createFile('/tmp/a.vhd', 'work'));

        await drop(
            target('library', 'other', 'other'),
            INTERNAL_MIME_TYPE,
            JSON.stringify([
                { name: '/tmp/a.vhd', logical_name: 'work' },
                { name: '/tmp/a.vhd', logical_name: 'work' }
            ])
        );

        expect(showErrorMessage).toHaveBeenCalledWith(
            'The selection contains files with duplicate names.'
        );
        expect(getFiles().map(file => file.logical_name)).toEqual(['work']);
    });
});
