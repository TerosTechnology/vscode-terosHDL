import {
    get_default_config,
    e_tools_nextpnr_target_family,
    e_tools_nextpnr_ice40_device,
    e_tools_nextpnr_ecp5_device
} from '../../../../src/colibri/config/config_declaration';
import { buildNextpnrArgs, buildPackArgs } from '../../../../src/colibri/project_manager/tool/nextpnr/commandBuilder';

describe('nextpnr Command Builder', () => {
    const defaultConfig = () => get_default_config().tools.nextpnr;

    describe('buildNextpnrArgs', () => {
        it('builds iCE40 arguments with PCF and omits unset optional arguments', () => {
            const config = {
                ...defaultConfig(),
                target_family: e_tools_nextpnr_target_family.ice40,
                pcf_file: 'board.pcf'
            };

            expect(buildNextpnrArgs(config, 'design.json', 'design.asc')).toEqual([
                '--json', 'design.json',
                '--up5k',
                '--pcf', 'board.pcf',
                '--asc', 'design.asc',
                '--seed', '1'
            ]);
        });

        it('builds ECP5 arguments with LPF and its architecture-specific output flag', () => {
            const config = {
                ...defaultConfig(),
                target_family: e_tools_nextpnr_target_family.ecp5,
                lpf_file: 'board.lpf',
                freq: 50,
                seed: 7,
                placer: 'heap',
                router: 'router1'
            };

            expect(buildNextpnrArgs(config, 'design.json', 'design.config')).toEqual([
                '--json', 'design.json',
                '--45k',
                '--lpf', 'board.lpf',
                '--textcfg', 'design.config',
                '--freq', '50',
                '--seed', '7',
                '--placer', 'heap',
                '--router', 'router1'
            ]);
        });

        it('builds Gowin arguments with the device, the family and the CST file', () => {
            const config = {
                ...defaultConfig(),
                target_family: e_tools_nextpnr_target_family.gowin,
                gowin_device: 'GW1NR-LV9QN88PC6/I5',
                gowin_family: 'GW1N-9C',
                cst_file: 'board.cst',
                freq: 27,
                extra_options: ['--vopt sspi_as_gpio', '--vopt mspi_as_gpio']
            };

            expect(buildNextpnrArgs(config, 'design.json', 'nextpnr_out.json')).toEqual([
                '--json', 'design.json',
                '--device', 'GW1NR-LV9QN88PC6/I5',
                '--vopt', 'family=GW1N-9C',
                '--vopt', 'cst=board.cst',
                '--write', 'nextpnr_out.json',
                '--freq', '27',
                '--seed', '1',
                '--vopt', 'sspi_as_gpio',
                '--vopt', 'mspi_as_gpio'
            ]);
        });

        it('requires the device and the family for Gowin', () => {
            const config = {
                ...defaultConfig(),
                target_family: e_tools_nextpnr_target_family.gowin,
                gowin_device: 'GW1NR-LV9QN88PC6/I5'
            };

            expect(() => buildNextpnrArgs(config, 'design.json', 'nextpnr_out.json'))
                .toThrow('gowin_device and gowin_family are required');
        });

        it('uses the generic JSON output option and appends extra options', () => {
            const config = {
                ...defaultConfig(),
                target_family: e_tools_nextpnr_target_family.generic,
                generic_arch_script: 'generic_arch.py',
                extra_options: ['--timing-allow-fail', '--ignore-loops']
            };

            expect(buildNextpnrArgs(config, 'design.json', 'placed.json')).toEqual([
                '--json', 'design.json',
                '--pre-pack', 'generic_arch.py',
                '--write', 'placed.json',
                '--seed', '1',
                '--timing-allow-fail',
                '--ignore-loops'
            ]);
        });

        it('requires generic_arch_script for the generic target family', () => {
            expect(() => buildNextpnrArgs(
                { ...defaultConfig(), target_family: e_tools_nextpnr_target_family.generic, generic_arch_script: '' },
                'design.json',
                'placed.json'
            )).toThrow('generic_arch_script is required for the generic target family.');
        });

        it('adds frequency only when it is greater than zero', () => {
            const args = buildNextpnrArgs(defaultConfig(), 'design.json', 'design.asc');
            expect(args).not.toContain('--freq');

            const configured = { ...defaultConfig(), freq: 25.5 };
            expect(buildNextpnrArgs(configured, 'design.json', 'design.asc')).toContain('25.5');
        });

        it('requires a valid target family, JSON input and output path', () => {
            const config = defaultConfig();
            expect(() => buildNextpnrArgs({ ...config, target_family: undefined }, 'design.json', 'out.asc'))
                .toThrow('Unsupported nextpnr target family');
            expect(() => buildNextpnrArgs(config, ' ', 'out.asc'))
                .toThrow('JSON input file is required');
            expect(() => buildNextpnrArgs(config, 'design.json', ''))
                .toThrow('output file is required');
        });

        it('rejects constraints belonging to a different architecture', () => {
            const ice40WithLpf = {
                ...defaultConfig(),
                target_family: e_tools_nextpnr_target_family.ice40,
                lpf_file: 'wrong-family.lpf'
            };
            const ecp5WithPcf = {
                ...defaultConfig(),
                target_family: e_tools_nextpnr_target_family.ecp5,
                pcf_file: 'wrong-family.pcf'
            };

            expect(() => buildNextpnrArgs(ice40WithLpf, 'design.json', 'out.asc'))
                .toThrow('lpf_file is only valid for the ECP5');
            expect(() => buildNextpnrArgs(ecp5WithPcf, 'design.json', 'out.config'))
                .toThrow('pcf_file is only valid for the iCE40');
        });

        it('validates numeric options', () => {
            expect(() => buildNextpnrArgs({ ...defaultConfig(), freq: -1 }, 'design.json', 'out.asc'))
                .toThrow('freq must be a finite number');
            expect(() => buildNextpnrArgs({ ...defaultConfig(), seed: 1.5 }, 'design.json', 'out.asc'))
                .toThrow('seed must be a finite integer');
        });

        it('rejects duplicate managed or repeated extra options', () => {
            expect(() => buildNextpnrArgs({ ...defaultConfig(), extra_options: ['--json', 'other.json'] },
                'design.json', 'out.asc')).toThrow('--json is managed');
            expect(() => buildNextpnrArgs({ ...defaultConfig(), extra_options: ['--timing-allow-fail', '--timing-allow-fail'] },
                'design.json', 'out.asc')).toThrow('Duplicate nextpnr option');
        });

        it('rejects empty extra option entries', () => {
            expect(() => buildNextpnrArgs({ ...defaultConfig(), extra_options: [''] }, 'design.json', 'out.asc'))
                .toThrow('extra_options must contain non-empty strings');
        });

        it('splits extra_options entries containing multiple flags separated by spaces', () => {
            const args = buildNextpnrArgs(
                { ...defaultConfig(), extra_options: ['--timing-allow-fail --no-tmdriv'] },
                'design.json',
                'out.asc'
            );
            expect(args).toContain('--timing-allow-fail');
            expect(args).toContain('--no-tmdriv');
        });

        it('rejects managed options in extra_options even when values are passed as separate tokens', () => {
            expect(() => buildNextpnrArgs(
                { ...defaultConfig(), extra_options: ['--freq 50'] },
                'design.json',
                'out.asc'
            )).toThrow('--freq is managed');
        });

        it('adds the report argument when requested and keeps it after passthrough options', () => {
            const config = { ...defaultConfig(), extra_options: ['--ignore-loops'] };
            expect(buildNextpnrArgs(config, 'design.json', 'design.asc', {
                reportFile: 'nextpnr_report.json'
            })).toEqual([
                '--json', 'design.json', '--up5k', '--asc', 'design.asc', '--seed', '1',
                '--ignore-loops', '--report', 'nextpnr_report.json'
            ]);
        });

        it('adds --gui at the end only when explicitly requested', () => {
            expect(buildNextpnrArgs(defaultConfig(), 'design.json', 'design.asc', { gui: true })).toEqual([
                '--json', 'design.json', '--up5k', '--asc', 'design.asc', '--seed', '1', '--gui'
            ]);
            expect(buildNextpnrArgs(defaultConfig(), 'design.json', 'design.asc')).not.toContain('--gui');
        });

        ['--gui', '--report', '--report=already.json', '--pre-pack'].forEach((option) => {
            it(`rejects ${option} in extra_options`, () => {
                expect(() => buildNextpnrArgs({ ...defaultConfig(), extra_options: [option] }, 'design.json', 'out.asc'))
                    .toThrow(option.split('=')[0] + ' is managed');
            });
        });

        it('normalizes package names according to the target family', () => {
            expect(buildNextpnrArgs(
                { ...defaultConfig(), target_family: e_tools_nextpnr_target_family.ice40, package: 'SG48' },
                'design.json',
                'design.asc'
        )).toEqual([
            '--json', 'design.json', '--up5k', '--package', 'sg48', '--asc', 'design.asc', '--seed', '1'
        ]);

        expect(buildNextpnrArgs(
            { ...defaultConfig(), target_family: e_tools_nextpnr_target_family.ecp5, package: 'cabga381' },
            'design.json',
            'design.config'
        )).toEqual([
            '--json', 'design.json', '--45k', '--package', 'CABGA381', '--textcfg', 'design.config', '--seed', '1'
        ]);
    });

        [
        '--package', '--up5k', '--lp4k', '--um-25k','--um-45k', '--um-85k',
        '--um5g-25k', '--um5g-45k', '--um5g-85k'
        ].forEach((option) => {
            it(`rejects managed device/package option ${option} in extra_options`, () => {
                expect(() => buildNextpnrArgs(
                    {
                        ...defaultConfig(),
                        target_family: option.startsWith('--um')
                            ? e_tools_nextpnr_target_family.ecp5
                            : e_tools_nextpnr_target_family.ice40,
                        extra_options: [option]
                    },
                        'design.json',
                        'out.asc'
                )).toThrow(option + ' is managed');
            });
        });

        it('rejects managed ECP5 device option in extra_options', () => {
            expect(() => buildNextpnrArgs(
                { ...defaultConfig(), target_family: e_tools_nextpnr_target_family.ecp5, extra_options: ['--12k'] },
                'design.json',
                'out.config'
            )).toThrow('--12k is managed');
        });

        ([
            [e_tools_nextpnr_ecp5_device.ecp5_um_25k, '--um-25k'],
            [e_tools_nextpnr_ecp5_device.ecp5_um_45k, '--um-45k'],
            [e_tools_nextpnr_ecp5_device.ecp5_um_85k, '--um-85k'],
            [e_tools_nextpnr_ecp5_device.ecp5_um5g_25k, '--um5g-25k'],
            [e_tools_nextpnr_ecp5_device.ecp5_um5g_45k, '--um5g-45k'],
            [e_tools_nextpnr_ecp5_device.ecp5_um5g_85k, '--um5g-85k']
        ] as const).forEach(([device, flag]) => {
            it(`builds ECP5 arguments for device ${device} with flag ${flag}`, () => {
                const config = {
                    ...defaultConfig(),
                    target_family: e_tools_nextpnr_target_family.ecp5,
                    ecp5_device: device
                };

                const args = buildNextpnrArgs(config, 'design.json', 'design.config');

                expect(args).toContain(flag);
            });
        });

        it('builds iCE40 arguments with the LP4K device', () => {
            const config = {
                ...defaultConfig(),
                target_family: e_tools_nextpnr_target_family.ice40,
                ice40_device: e_tools_nextpnr_ice40_device.lp4k
            };
            const args = buildNextpnrArgs(config, 'design.json', 'design.asc');
            expect(args).toContain('--lp4k');
        });
    });

    describe('buildPackArgs', () => {
        it('builds iCE40 pack arguments as positional input/output', () => {
            expect(buildPackArgs(
                e_tools_nextpnr_target_family.ice40,
                'nextpnr_out.asc',
                'nextpnr_out.bin'
            )).toEqual(['nextpnr_out.asc', 'nextpnr_out.bin']);
        });

        it('builds ECP5 pack arguments using --input/--bit flags', () => {
            expect(buildPackArgs(
                e_tools_nextpnr_target_family.ecp5,
                'nextpnr_out.config',
                'nextpnr_out.bit'
            )).toEqual(['--input', 'nextpnr_out.config', '--bit', 'nextpnr_out.bit']);
        });

        it('builds Gowin pack arguments with the device family', () => {
            expect(buildPackArgs(
                e_tools_nextpnr_target_family.gowin,
                'nextpnr_out.json',
                'nextpnr_out.fs',
                'GW1N-9C'
            )).toEqual(['-d', 'GW1N-9C', '-o', 'nextpnr_out.fs', 'nextpnr_out.json']);
            expect(() => buildPackArgs(
                e_tools_nextpnr_target_family.gowin,
                'nextpnr_out.json',
                'nextpnr_out.fs'
            )).toThrow('gowin_family is required');
        });

        it('rejects generic target family for bitstream generation', () => {
            expect(() => buildPackArgs(
                e_tools_nextpnr_target_family.generic,
                'nextpnr_out.json',
                'nextpnr_out.bit'
            )).toThrow('Bitstream generation is not supported for the generic target family.');
        });

    });

    it('ignores the ECP5 device when building iCE40 arguments', () => {
        const config = {
            ...defaultConfig(),
            target_family: e_tools_nextpnr_target_family.ice40,
            ice40_device: e_tools_nextpnr_ice40_device.hx8k,
            ecp5_device: e_tools_nextpnr_ecp5_device.ecp5_85k
        };

        const args = buildNextpnrArgs(config, 'design.json', 'design.asc');

        expect(args).toContain('--hx8k');
        expect(args).not.toContain('--85k');
    });

    it('ignores the iCE40 device when building ECP5 arguments', () => {
        const config = {
            ...defaultConfig(),
            target_family: e_tools_nextpnr_target_family.ecp5,
            ecp5_device: e_tools_nextpnr_ecp5_device.ecp5_25k,
            ice40_device: e_tools_nextpnr_ice40_device.hx8k
        };

        const args = buildNextpnrArgs(config, 'design.json', 'design.config');

        expect(args).toContain('--25k');
        expect(args).not.toContain('--hx8k');
    });
});
