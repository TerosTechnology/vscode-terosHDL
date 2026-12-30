import { Dependency, ProjectProvider } from '../../src/teroshdl/features/tree_views/dependency/element';
import { Multi_project_manager } from 'colibri/project_manager/multi_project_manager';

jest.mock('vscode', () => ({
    TreeItem: class {
        constructor(public label: string, public collapsibleState: number) { }
    },
    TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
    EventEmitter: class {
        event = jest.fn();
        fire = jest.fn();
    },
    Uri: { file: (fsPath: string) => ({ fsPath }) }
}), { virtual: true });

jest.mock('../../src/teroshdl/features/tree_views/utils', () => ({
    get_icon: (name: string) => name
}));

describe('Hierarchy view', () => {
    test.each([
        ['/prj/uart.vhd', 'uart_rx', 'uart_rx', 'uart.vhd', 'vhdl'],
        ['/prj/uart.vhdl', 'uart_rx', 'uart_rx', 'uart.vhdl', 'vhdl'],
        ['/prj/fifo.v', 'fifo_sync', 'fifo_sync', 'fifo.v', 'verilog'],
        ['/prj/fifo.sv', 'fifo_sync', 'fifo_sync', 'fifo.sv', 'systemverilog'],
        ['/prj/empty.vhd', 'empty.vhd', 'empty', 'empty.vhd', 'vhdl'],
    ])('shows the name, file and icon of %s', (path, entity, label, description, icon) => {
        const item = new Dependency(path, entity);
        expect(item.label).toBe(label);
        expect(item.description).toBe(description);
        expect(item.iconPath).toBe(icon);
        expect(item.get_path()).toBe(path);
    });

    test('uses the same format for the top file and its dependencies', async () => {
        const project = {
            get_config: () => ({ general: { general: { pypath: '' } } }),
            get_dependency_tree: async () => ({
                successful: true,
                result: [
                    { filename: '/prj/top.vhd', entity: 'top_entity', dependencies: ['/prj/fifo.sv'] },
                    { filename: '/prj/fifo.sv', entity: 'fifo_sync', dependencies: [] }
                ]
            }),
            get_project_definition: () => ({
                toplevel_path_manager: { get: async () => ['/prj/top.vhd'] }
            })
        };
        const provider = new ProjectProvider(
            { get_selected_project: () => project } as unknown as Multi_project_manager
        );
        await provider.refresh();

        const [top] = await provider.getChildren();
        expect([top.label, top.description, top.iconPath]).toEqual(['top_entity', 'top.vhd', 'vhdl']);

        const [child] = await provider.getChildren(top);
        expect([child.label, child.description, child.iconPath]).toEqual(['fifo_sync', 'fifo.sv', 'systemverilog']);
    });
});
