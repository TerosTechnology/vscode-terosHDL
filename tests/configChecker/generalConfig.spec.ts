import { get_default_config } from '../../src/colibri/config/config_declaration';
import { check_python_package, get_python_path } from '../../src/colibri/process/python';
import { checkBinary } from '../../src/colibri/toolChecker/utils';
import { checkGeneralConfig } from '../../src/teroshdl/features/configChecker/generalConfig';

jest.mock('../../src/colibri/toolChecker/utils', () => ({
    checkBinary: jest.fn()
}));
jest.mock('../../src/colibri/process/python', () => ({
    get_python_path: jest.fn(),
    check_python_package: jest.fn()
}));

const MAKE_HELP = 'installation_checklist/installation#4-make';

function mockSetup(makeFound: boolean, pythonFound: boolean) {
    (checkBinary as jest.Mock).mockResolvedValue({
        displayName: 'make',
        binaryPath: '',
        messageList: [],
        successfulFind: makeFound,
        successfulConfig: makeFound
    });
    (get_python_path as jest.Mock).mockResolvedValue({
        python_path: 'python3',
        python_complete_path: '/usr/bin/python3',
        checkMessageList: [],
        successful: pythonFound
    });
    (check_python_package as jest.Mock).mockResolvedValue(true);
}

describe('General configuration in Verify Setup', () => {
    test('passes when make and Python are found', async () => {
        mockSetup(true, true);
        const report = await checkGeneralConfig(get_default_config());
        expect(report).toContain('Correctly configured');
        expect(report).not.toContain(MAKE_HELP);
    });

    test('fails when make is missing, even if Python is correct', async () => {
        mockSetup(false, true);
        const report = await checkGeneralConfig(get_default_config());
        expect(report).toContain('Some checks failed');
        expect(report).toContain(MAKE_HELP);
    });

    test('fails when Python is missing', async () => {
        mockSetup(true, false);
        const report = await checkGeneralConfig(get_default_config());
        expect(report).toContain('Some checks failed');
    });
});
