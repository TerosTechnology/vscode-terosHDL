import * as fs from 'fs';
import * as os from 'os';
import * as path_lib from 'path';
import { Modelsim } from '../../src/colibri/linter/modelsim';
import { LINTER_ERROR_SEVERITY } from '../../src/colibri/linter/common';

// ModelSim is not free, so the tests use scripts that work like the real tools: vlib creates the library
// and the compilers fail if the library does not exist.
const VLIB = `#!/bin/sh
echo "vlib $*" >> "$(dirname "$0")/calls.txt"
if [ -e "$1" ]; then echo "** Warning: (vlib-34) Library already exists at \\"$1\\"."; exit 0; fi
mkdir "$1" && touch "$1/_info"
`;
const COMPILER = `#!/bin/sh
echo "$(basename "$0") $*" >> "$(dirname "$0")/calls.txt"
while [ $# -gt 1 ]; do
  if [ "$1" = "-work" ]; then library="$2"; fi
  shift
done
if [ ! -f "$library/_info" ]; then
  echo "** Error: (vlog-66) Execution of vlib failed. Please check the error log for more details."
  exit 1
fi
echo "** Error: $1(3): (vlog-2730) Undefined variable: 'b'."
echo "** Warning: $1(5): (vlog-2623) Undefined variable: 'c'."
exit 1
`;

const describe_unix = process.platform === 'win32' ? describe.skip : describe;

describe_unix('modelsim linter', () => {
    let base_folder = '';
    let tool_folder = '';
    let source_folder = '';

    function get_calls(): string[] {
        return fs.readFileSync(path_lib.join(tool_folder, 'calls.txt'), 'utf8').trim().split('\n');
    }

    function save_tool(name: string, content: string) {
        fs.writeFileSync(path_lib.join(tool_folder, name), content, { mode: 0o755 });
    }

    beforeEach(() => {
        base_folder = fs.mkdtempSync(path_lib.join(os.tmpdir(), 'modelsim test '));
        tool_folder = path_lib.join(base_folder, 'my tools');
        source_folder = path_lib.join(base_folder, 'my sources');
        fs.mkdirSync(tool_folder);
        fs.mkdirSync(source_folder);
        save_tool('vlib', VLIB);
        save_tool('vlog', COMPILER);
        save_tool('vcom', COMPILER);
    });

    afterEach(() => {
        fs.rmSync(base_folder, { recursive: true, force: true });
    });

    it.each([
        ['adder.v', 'vlog', '-quiet -nologo -work'],
        ['adder.sv', 'vlog', '-quiet -nologo -sv -work'],
        ['adder.vhd', 'vcom', '-quiet -nologo -2008 -work'],
    ])('creates the library before the compilation of %s', async (name, binary, arguments_start) => {
        const file = path_lib.join(source_folder, name);
        fs.writeFileSync(file, '');

        const errors = await new Modelsim().lint_from_file(file, { path: tool_folder, argument: '' });

        expect(errors.map(error => [error.severity, error.code, error.location.position[0]])).toEqual([
            [LINTER_ERROR_SEVERITY.ERROR, 'vlog-2730', 2],
            [LINTER_ERROR_SEVERITY.WARNING, 'vlog-2623', 4]
        ]);

        const calls = get_calls();
        expect(calls).toHaveLength(2);
        const library = calls[0].replace('vlib ', '');
        expect(calls[1]).toContain(`${binary} ${arguments_start} ${library}`);
        // The library is temporary
        expect(fs.existsSync(path_lib.dirname(library))).toBe(false);
        expect(fs.readdirSync(source_folder)).toEqual([name]);
    });

    it('uses a different library in each execution', async () => {
        const file = path_lib.join(source_folder, 'adder.v');
        fs.writeFileSync(file, '');
        const options = { path: tool_folder, argument: '' };

        await Promise.all([new Modelsim().lint_from_file(file, options), new Modelsim().lint_from_file(file, options)]);

        const library_list = get_calls().filter(call => call.startsWith('vlib '));
        expect(library_list).toHaveLength(2);
        expect(library_list[0]).not.toBe(library_list[1]);
    });

    it('shows the errors without line in the first line', async () => {
        save_tool('vlib', '#!/bin/sh\nexit 1\n');
        const file = path_lib.join(source_folder, 'adder.v');
        fs.writeFileSync(file, '');

        const errors = await new Modelsim().lint_from_file(file, { path: tool_folder, argument: '' });

        expect(errors).toHaveLength(1);
        expect(errors[0].code).toBe('vlog-66');
        expect(errors[0].location.position).toEqual([0, 0]);
    });
});
