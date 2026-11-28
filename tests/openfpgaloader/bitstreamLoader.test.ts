import { extractProgressPercent, buildLoadArgs, loadBitstream, loadBitstreamStream } from '../../src/colibri/project_manager/tool/openfpgaloader/bitstreamLoader';
import { executeCommandWait } from '../../src/colibri/project_manager/tool/openfpgaloader/executor';
import * as file_utils from 'colibri/utils/file_utils';
import { spawn } from 'child_process';
import { EventEmitter } from 'events';

jest.mock('../../src/colibri/project_manager/tool/openfpgaloader/executor');
jest.mock('colibri/utils/file_utils');
jest.mock('child_process');

describe('bitstreamLoader', () => {
    const mockConfig = {
        binary: 'openFPGALoader',
        // @ts-ignore
        get_binary: () => 'openFPGALoader'
    };

    beforeEach(() => {
        jest.clearAllMocks();
        // @ts-ignore
        (file_utils.check_if_path_exist as jest.Mock).mockReturnValue(true);
    });

    describe('extractProgressPercent', () => {
        it('should extract percentage correctly', () => {
            expect(extractProgressPercent('[INFO] 50% progress')).toBe(50);
            expect(extractProgressPercent('some random text [10%]')).toBe(10);
            expect(extractProgressPercent('invalid')).toBeUndefined();
            expect(extractProgressPercent('[150%]')).toBeUndefined();
            expect(extractProgressPercent('[-10%]')).toBeUndefined();
        });
    });

    describe('buildLoadArgs', () => {
        it('should build correct arguments', () => {
            const args = buildLoadArgs('board1', '/path/to/file.bit', {
                cable: 'jtag0',
                verify: true,
                reset: true,
                freq: 10000000,
                verbose: true
            });
            expect(args).toEqual(['-b', 'board1', '/path/to/file.bit', '--cable', 'jtag0', '--verify', '--reset', '--freq', '10000000', '--verbose']);
        });

        it('should build minimal arguments', () => {
            const args = buildLoadArgs('board1', '/path/to/file.bit');
            expect(args).toEqual(['-b', 'board1', '/path/to/file.bit']);
        });
    });

    describe('loadBitstream', () => {
        it('should return error if file does not exist', async () => {
            // @ts-ignore
            (file_utils.check_if_path_exist as jest.Mock).mockReturnValue(false);
            const result = await loadBitstream(mockConfig as any, 'board1', 'nonexistent.bit');
            expect(result.successful).toBe(false);
            expect(result.msg).toContain('Bitstream file not found');
        });

        it('should return error if frequency is invalid', async () => {
            const result = await loadBitstream(mockConfig as any, 'board1', 'file.bit', { freq: -100 });
            expect(result.successful).toBe(false);
            expect(result.msg).toBe('JTAG frequency must be a positive number.');
        });

        it('should return successful if command executes successfully', async () => {
            // @ts-ignore
            (executeCommandWait as jest.Mock).mockResolvedValue({
                successful: true,
                stdout: 'Success',
                stderr: ''
            });

            const result = await loadBitstream(mockConfig as any, 'board1', 'file.bit');
            expect(result.successful).toBe(true);
            expect(result.msg).toBe('Success');
        });

        it('should return mapped error message if command fails', async () => {
            // @ts-ignore
            (executeCommandWait as jest.Mock).mockResolvedValue({
                successful: false,
                stdout: '',
                stderr: 'Device busy'
            });

            const result = await loadBitstream(mockConfig as any, 'board1', 'file.bit');
            expect(result.successful).toBe(false);
            expect(result.msg).toBe('Device busy. Another process is using the JTAG cable/device.');
        });

        it('should return error on command exception', async () => {
            // @ts-ignore
            (executeCommandWait as jest.Mock).mockRejectedValue(new Error('Unexpected error'));

            const result = await loadBitstream(mockConfig as any, 'board1', 'file.bit');
            expect(result.successful).toBe(false);
            expect(result.msg).toBe('Unexpected error');
        });
    });

    describe('loadBitstreamStream', () => {
        beforeEach(() => {
            jest.useFakeTimers();
        });

        afterEach(() => {
            jest.useRealTimers();
        });

        it('should start the child process', () => {
            const mockChild = new EventEmitter() as any;
            mockChild.stdout = new EventEmitter();
            mockChild.stderr = new EventEmitter();
            mockChild.kill = jest.fn();

            // @ts-ignore
            (spawn as jest.Mock).mockReturnValue(mockChild);

            const onOutput = jest.fn();
            const callback = jest.fn();
            const onProgress = jest.fn();

            const child = loadBitstreamStream(
                mockConfig as any,
                'board1',
                'file.bit',
                {},
                onOutput,
                callback,
                onProgress
            );

            expect(child).toBeDefined();
            expect(spawn).toHaveBeenCalled();
        });

        it('should return undefined and callback with error if inputs are invalid', () => {
            // @ts-ignore
            (file_utils.check_if_path_exist as jest.Mock).mockReturnValue(false);
            const callback = jest.fn();

            const child = loadBitstreamStream(
                mockConfig as any,
                'board1',
                'nonexistent.bit',
                {},
                jest.fn(),
                callback
            );

            expect(child).toBeUndefined();
            jest.runAllTimers();
            expect(callback).toHaveBeenCalledWith({
                successful: false,
                msg: expect.stringContaining('Bitstream file not found')
            });
        });

        it('should handle progress updates', () => {
            const mockChild = new EventEmitter() as any;
            mockChild.stdout = new EventEmitter();
            mockChild.stderr = new EventEmitter();
            mockChild.kill = jest.fn();

            // @ts-ignore
            (spawn as jest.Mock).mockReturnValue(mockChild);

            const onOutput = jest.fn();
            const callback = jest.fn();
            const onProgress = jest.fn();

            loadBitstreamStream(
                mockConfig as any,
                'board1',
                'file.bit',
                {},
                onOutput,
                callback,
                onProgress
            );

            mockChild.stdout.emit('data', '[INFO] 25% progress\n');
            mockChild.stdout.emit('data', '[INFO] 50% progress\n');
            mockChild.stdout.emit('data', '[INFO] 75% progress\n');
            mockChild.stdout.emit('data', '[INFO] 100% progress\n');

            expect(onProgress).toHaveBeenCalledWith(25);
            expect(onProgress).toHaveBeenCalledWith(50);
            expect(onProgress).toHaveBeenCalledWith(75);
            expect(onProgress).toHaveBeenCalledWith(100);
        });

        it('should handle successful completion', () => {
            const mockChild = new EventEmitter() as any;
            mockChild.stdout = new EventEmitter();
            mockChild.stderr = new EventEmitter();
            mockChild.kill = jest.fn();

            // @ts-ignore
            (spawn as jest.Mock).mockReturnValue(mockChild);

            const onOutput = jest.fn();
            const callback = jest.fn();

            loadBitstreamStream(
                mockConfig as any,
                'board1',
                'file.bit',
                {},
                onOutput,
                callback
            );

            mockChild.stdout.emit('data', 'All done!\n');
            mockChild.emit('close', 0);

            expect(callback).toHaveBeenCalledWith({
                successful: true,
                msg: 'All done!'
            });
        });

        it('should handle error on close', () => {
            const mockChild = new EventEmitter() as any;
            mockChild.stdout = new EventEmitter();
            mockChild.stderr = new EventEmitter();
            mockChild.kill = jest.fn();

            // @ts-ignore
            (spawn as jest.Mock).mockReturnValue(mockChild);

            const onOutput = jest.fn();
            const callback = jest.fn();

            loadBitstreamStream(
                mockConfig as any,
                'board1',
                'file.bit',
                {},
                onOutput,
                callback
            );

            mockChild.stderr.emit('data', 'Error occurred\n');
            mockChild.emit('close', 1);

            expect(callback).toHaveBeenCalledWith({
                successful: false,
                msg: 'Error occurred'
            });
        });
    });
});
