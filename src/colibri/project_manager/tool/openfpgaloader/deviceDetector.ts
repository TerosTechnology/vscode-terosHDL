import { t_loader_boards_result } from '../common';
import { executeCommandWait } from './executor';
import { parseDetectOutput, parseDetectionError, t_openfpgaloader_config } from './utils';

const DETECTION_TIMEOUT_SECONDS = 15;

export async function detectDevices(
    config: t_openfpgaloader_config,
    cwd: string
): Promise<t_loader_boards_result> {
    const result = await executeCommandWait(
        config,
        ['--detect'],
        cwd,
        DETECTION_TIMEOUT_SECONDS
    );

    if (!result.successful) {
        return {
            board_list: [],
            successful: false,
            msg: parseDetectionError(result.stderr)
        };
    }

    const boardList = parseDetectOutput(result.stdout);
    return {
        board_list: boardList,
        successful: true,
        msg: boardList.length > 0 ? '' : 'No devices found'
    };
}
