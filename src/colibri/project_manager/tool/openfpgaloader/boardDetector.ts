import { executeCommandWait } from './executor';
import { t_openfpgaloader_config } from './utils';

export type t_openfpgaloader_board = {
    name: string;
    cable: string;
};

export type t_openfpgaloader_board_result = {
    board_list: t_openfpgaloader_board[];
    successful: boolean;
    msg: string;
};

// openFPGALoader >= 1.0 prints this instead of leaving the column empty
const UNDEFINED_VALUE = 'Undefined';

/**
 * Parses the output of openFPGALoader --list-boards. The columns depend on the version:
 *   - 0.x: board name, cable name (empty if the board has no default cable)
 *   - 1.x: board name, cable name, FPGA part ("Undefined" if there is no value)
 */
export function parseBoardList(stdout: string): t_openfpgaloader_board[] {
    const boards: t_openfpgaloader_board[] = [];
    let maxColumns = 2;

    for (const line of stdout.split(/\r?\n/)) {
        const trimmedLine = line.trim();

        if (trimmedLine === '' || trimmedLine === 'empty') {
            continue;
        }

        if (trimmedLine.startsWith('board name')) {
            maxColumns = trimmedLine.includes('fpga_part') ? 3 : 2;
            continue;
        }

        const columns = trimmedLine.split(/\s+/);
        if (columns.length > maxColumns) {
            continue;
        }

        const name = columns[0];
        const cable = columns[1] === undefined || columns[1] === UNDEFINED_VALUE ? '' : columns[1];

        boards.push({ name, cable });
    }

    return boards;
}

export async function listBoards(
    config: t_openfpgaloader_config,
    cwd: string
): Promise<t_openfpgaloader_board_result> {
    try {
        const result = await executeCommandWait(config, ['--list-boards'], cwd);

        if (!result.successful) {
            return {
                board_list: [],
                successful: false,
                msg: result.stderr || result.stdout || 'Unable to list OpenFPGALoader boards.'
            };
        }

        return {
            board_list: parseBoardList(result.stdout),
            successful: true,
            msg: ''
        };
    }
    catch (error) {
        return {
            board_list: [],
            successful: false,
            msg: error instanceof Error ? error.message : String(error)
        };
    }
}
