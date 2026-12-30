import { detectDevices } from '../../../../src/colibri/project_manager/tool/openfpgaloader/deviceDetector';
import { executeCommandWait } from '../../../../src/colibri/project_manager/tool/openfpgaloader/executor';
import { PERMISSION_MESSAGE } from '../../../../src/colibri/project_manager/tool/openfpgaloader/utils';
import { p_result } from '../../../../src/colibri/process/common';

jest.mock('../../../../src/colibri/project_manager/tool/openfpgaloader/executor', () => ({
    executeCommandWait: jest.fn()
}));

const mockedExecuteCommandWait = executeCommandWait as jest.MockedFunction<typeof executeCommandWait>;

function createResult(
    stdout: string,
    stderr = '',
    successful = true
): p_result {
    return {
        command: 'openFPGALoader',
        stdout,
        stderr,
        return_value: successful ? 0 : -1,
        successful
    };
}

describe('openfpgaloader deviceDetector', () => {
    const config = {
        installation_path: ''
    };

    const cwd = '/tmp';

    beforeEach(() => {
        jest.clearAllMocks();
    });

    it('detects devices from the text output', async () => {
        const textOutput = [
            'empty',
            'Jtag frequency : requested 6.00MHz   -> real 6.00MHz',
            'index 0:',
            '\tidcode 0x10f4043',
            '\tmanufacturer lattice',
            '\tfamily ice40',
            '\tmodel  LP384-CM49',
            '\tirlength 8'
        ].join('\n');

        mockedExecuteCommandWait.mockResolvedValueOnce(createResult(textOutput));

        const result = await detectDevices(config, cwd);

        expect(mockedExecuteCommandWait).toHaveBeenCalledTimes(1);
        expect(mockedExecuteCommandWait).toHaveBeenCalledWith(
            config,
            ['--detect'],
            cwd,
            15
        );
        expect(result).toEqual({
            board_list: [{ family: 'ice40', part_list: ['LP384-CM49'] }],
            successful: true,
            msg: ''
        });
    });

    it('groups several devices of the same chain by family', async () => {
        const textOutput = [
            'index 0:',
            '\tfamily artix a7 35t',
            '\tmodel  xc7a35',
            'index 1:',
            '\tfamily artix a7 35t',
            '\tmodel  xc7a35t',
            'index 2:',
            '\tfamily ice40',
            '\tmodel  LP384-CM49'
        ].join('\n');

        mockedExecuteCommandWait.mockResolvedValueOnce(createResult(textOutput));

        const result = await detectDevices(config, cwd);

        expect(result.board_list).toEqual([
            { family: 'artix a7 35t', part_list: ['xc7a35', 'xc7a35t'] },
            { family: 'ice40', part_list: ['LP384-CM49'] }
        ]);
    });

    it('returns an error when detection times out', async () => {
        mockedExecuteCommandWait.mockResolvedValueOnce(createResult('', 'Timeout reached', false));

        const result = await detectDevices(config, cwd);

        expect(mockedExecuteCommandWait).toHaveBeenCalledTimes(1);
        expect(result).toEqual({
            board_list: [],
            successful: false,
            msg: 'Timeout while detecting devices. Check the cable and drivers.'
        });
    });

    it('returns an error when the USB/JTAG backend is missing', async () => {
        mockedExecuteCommandWait.mockResolvedValueOnce(createResult('', 'libftdi: backend not found', false));

        const result = await detectDevices(config, cwd);

        expect(result.successful).toBe(false);
        expect(result.msg).toContain('USB/JTAG backend or driver');
    });

    it('returns an error when device access is denied', async () => {
        mockedExecuteCommandWait.mockResolvedValueOnce(
            createResult('', 'usb_open() failed: Permission denied', false)
        );

        const result = await detectDevices(config, cwd);

        expect(result).toEqual({
            board_list: [],
            successful: false,
            msg: PERMISSION_MESSAGE
        });
    });

    it('returns an error when no cable or device is connected', async () => {
        // Real output of openFPGALoader v0.13.1 with nothing plugged in
        mockedExecuteCommandWait.mockResolvedValueOnce(createResult(
            'empty\nNo cable or board specified: using direct ft2232 interface',
            'unable to open ftdi device: -3 (device not found)\nJTAG init failed with: unable to open ftdi device',
            false
        ));

        const result = await detectDevices(config, cwd);

        expect(result.successful).toBe(false);
        expect(result.msg).toContain('JTAG device or cable not found');
    });

    it('returns an empty board list when no devices are detected', async () => {
        mockedExecuteCommandWait.mockResolvedValueOnce(createResult('empty'));

        const result = await detectDevices(config, cwd);

        expect(result).toEqual({
            board_list: [],
            successful: true,
            msg: 'No devices found'
        });
    });
});
