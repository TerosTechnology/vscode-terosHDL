import { ChildProcess } from 'child_process';
import * as path from 'path';
import { p_result } from '../../../process/common';
import { t_project_definition } from '../../project_definition';
import {
	e_tools_nextpnr_target_family,
	e_tools_yosys_synthesis_target
} from '../../../config/config_declaration';
import { buildNextpnrArgs, buildPackArgs } from './commandBuilder';
import { executeBinary, executeCommand, getPackerBinary } from './executor';
import { findProjectCstFile, getConstraintsFile, validateJsonFile } from './utils';
import { LoggerBase } from '../../../logger/logger';
import * as fs from 'fs';

/** Extension of the Place & Route output (nextpnr_out.*) of each family. */
const PNR_EXTENSION: Record<e_tools_nextpnr_target_family, string> = {
	[e_tools_nextpnr_target_family.ice40]: 'asc',
	[e_tools_nextpnr_target_family.ecp5]: 'config',
	[e_tools_nextpnr_target_family.gowin]: 'json',
	[e_tools_nextpnr_target_family.generic]: 'json'
};

/** Extension of the bitstream (nextpnr_out.*). Families without packer are not here. */
const BITSTREAM_EXTENSION: Partial<Record<e_tools_nextpnr_target_family, string>> = {
	[e_tools_nextpnr_target_family.ice40]: 'bin',
	[e_tools_nextpnr_target_family.ecp5]: 'bit',
	[e_tools_nextpnr_target_family.gowin]: 'fs'
};

/** Yosys setting with the JSON netlist of each synthesis target. */
const YOSYS_JSON_FIELD: Record<
	e_tools_yosys_synthesis_target,
	'ice40_output_json' | 'ecp5_output_json' | 'gowin_output_json'
> = {
	[e_tools_yosys_synthesis_target.ice40]: 'ice40_output_json',
	[e_tools_yosys_synthesis_target.ecp5]: 'ecp5_output_json',
	[e_tools_yosys_synthesis_target.gowin]: 'gowin_output_json'
};

function createErrorResult(command: string, errorMessage: string): p_result {
	return {
		command,
		stdout: '',
		stderr: errorMessage,
		return_value: 1,
		successful: false
	};
}

function reportError(
	command: string,
	errorMessage: string,
	callback: (result: p_result) => void,
	toolLogger: LoggerBase
): ChildProcess {
	toolLogger.appendLine(`[nextpnr] Error: ${errorMessage}`);
	setTimeout(() => callback(createErrorResult(command, errorMessage)), 0);
	return {} as ChildProcess;
}

function resolveJsonInput(projectDefinition: t_project_definition): string {
	const nextpnrConfig = projectDefinition.config.tools.nextpnr;
	const yosysConfig = projectDefinition.config.tools.yosys;
	const configuredJsonFile = nextpnrConfig.json_file?.trim() ?? '';
	if (configuredJsonFile !== '') {
		const jsonPath = path.isAbsolute(configuredJsonFile)
			? configuredJsonFile
			: path.resolve(projectDefinition.project_disk_path, configuredJsonFile);
		const validation = validateJsonFile(jsonPath);
		if (!validation.valid) {
			throw new Error(`${validation.error}. Configure json_file with a valid JSON netlist.`);
		}
		return jsonPath;
	}

	if (nextpnrConfig.target_family === e_tools_nextpnr_target_family.generic) {
		throw new Error('json_file is required for the generic target family.');
	}

	const field = YOSYS_JSON_FIELD[yosysConfig.synthesis_target];
	if (field === undefined) {
		throw new Error(`Unsupported Yosys synthesis target: ${yosysConfig.synthesis_target}`);
	}

	const configuredJson = yosysConfig[field];
	if (typeof configuredJson !== 'string' || configuredJson.trim() === '') {
		throw new Error(
			`No Yosys JSON output is configured (${field}). Configure it and run Yosys synthesis before nextpnr.`
		);
	}

	const jsonPath = path.isAbsolute(configuredJson)
		? configuredJson
		: path.resolve(projectDefinition.project_disk_path, configuredJson);
	const validation = validateJsonFile(jsonPath);
	if (!validation.valid) {
		throw new Error(
			`${validation.error}. Configure Yosys to generate this JSON netlist and run Yosys synthesis before nextpnr.`
		);
	}

	// A device-specific Yosys netlist must match the nextpnr architecture.
	if (String(nextpnrConfig.target_family) !== String(yosysConfig.synthesis_target)) {
		throw new Error(
			`Yosys synthesis target (${yosysConfig.synthesis_target}) does not match ` +
			`nextpnr target family (${nextpnrConfig.target_family}).`
		);
	}

	return jsonPath;
}

function runNextpnr(
	projectDefinition: t_project_definition,
	toolLogger: LoggerBase,
	callback: (result: p_result) => void,
	options: { gui?: boolean; reportFile?: string } = {},
	taskName = 'nextpnr P&R'
): ChildProcess {
	const config = projectDefinition.config.tools.nextpnr;

	try {
		const jsonFile = resolveJsonInput(projectDefinition);
		const constraintsConfig = {
			...config,
			pcf_file: resolveProjectPath(projectDefinition.project_disk_path, config.pcf_file),
			lpf_file: resolveProjectPath(projectDefinition.project_disk_path, config.lpf_file),
			cst_file: resolveCstFile(projectDefinition),
			generic_arch_script: resolveProjectPath(projectDefinition.project_disk_path, config.generic_arch_script)
		};
		const constraintsFile = getConstraintsFile(constraintsConfig, config.target_family);
		const outputExtension = PNR_EXTENSION[config.target_family];
		const outputFile = path.join(projectDefinition.project_disk_path, `nextpnr_out.${outputExtension}`);
		const commandConfig = constraintsFile
			? {
				...constraintsConfig,
				pcf_file: config.target_family === e_tools_nextpnr_target_family.ice40 ? constraintsFile : '',
				lpf_file: config.target_family === e_tools_nextpnr_target_family.ecp5 ? constraintsFile : '',
				cst_file: config.target_family === e_tools_nextpnr_target_family.gowin ? constraintsFile : ''
			}
			: constraintsConfig;
		const args = buildNextpnrArgs(commandConfig, jsonFile, outputFile, options);

		return executeCommand(config, args, projectDefinition.project_disk_path, callback, toolLogger);
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return reportError(taskName, message, callback, toolLogger);
	}
}

function resolveProjectPath(projectPath: string, filePath: string): string {
	if (typeof filePath !== 'string' || filePath.trim() === '' || path.isAbsolute(filePath)) {
		return filePath;
	}
	return path.resolve(projectPath, filePath);
}

function resolveCstFile(projectDefinition: t_project_definition): string {
	const { cst_file: cstFile, target_family: targetFamily } = projectDefinition.config.tools.nextpnr;
	if (targetFamily !== e_tools_nextpnr_target_family.gowin || cstFile.trim() !== '') {
		return resolveProjectPath(projectDefinition.project_disk_path, cstFile);
	}
	return findProjectCstFile(projectDefinition.file_manager.get().map(file => file.name));
}

/** Run nextpnr place-and-route from the JSON output configured in Yosys. */
export function runNextpnrPnR(
	projectDefinition: t_project_definition,
	toolLogger: LoggerBase,
	callback: (result: p_result) => void
): ChildProcess {
	const outputFiles = [
		'nextpnr_out.asc',
		'nextpnr_out.config',
		'nextpnr_out.bit',
		'nextpnr_out.bin',
		'nextpnr_out.fs',
		'nextpnr_out.json',
		'nextpnr_report.json'
	];

	try { 
		for (const file of outputFiles) {
			fs.rmSync(path.join(projectDefinition.project_disk_path, file), { force: true });
		}
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return reportError('nextpnr P&R', message, callback, toolLogger);
	}

	return runNextpnr(
		projectDefinition,
		toolLogger,
		callback,
		{ reportFile: 'nextpnr_report.json' },
		'nextpnr P&R'
	);
}

/** Open the native nextpnr GUI for supported architectures. */
export function runNextpnrGui(
	projectDefinition: t_project_definition,
	toolLogger: LoggerBase,
	callback: (result: p_result) => void
): ChildProcess {
	toolLogger.appendLine(
		'[nextpnr] GUI opened with the synthesized netlist. ' +
		'Use Pack, Place and Route in the GUI toolbar to view placement and routing.'
	);

	const handleGuiResult = (result: p_result): void => {
		const output = `${result.stderr}\n${result.stdout}`;
		const unsupportedGuiPatterns = [
			/(?:gui|qt)[^\n]*(?:not supported|not enabled|disabled|not compiled|unavailable|missing)/i,
			/(?:not supported|not enabled|disabled|not compiled|unavailable|missing)[^\n]*(?:gui|qt)/i,
			/(?:unrecogni[sz]ed|unknown|invalid|unexpected)\s+(?:option|argument|flag)[^\n]*--gui/i,
			/unrecogni[sz]ed option[^\n]*--gui/i,
			/option[^\n]*--gui[^\n]*unrecogni[sz]ed/i
		];
		const missingGuiSupport = unsupportedGuiPatterns.some(pattern => pattern.test(output));
		if (!result.successful && missingGuiSupport) {
			const errorMessage = 'This nextpnr binary has no GUI (Qt) support.';
			toolLogger.appendLine(`[nextpnr] Error: ${errorMessage}`);
			callback({
				...result,
				stderr: errorMessage
			});
			return;
		}
		callback(result);
	};

	return runNextpnr(
		projectDefinition,
		toolLogger,
		handleGuiResult,
		{ gui: true },
		'nextpnr GUI'
	);
}

/** Load the report generated by nextpnr and return it to the frontend. */
export function runNextpnrReport(
	projectDefinition: t_project_definition,
	toolLogger: LoggerBase,
	callback: (result: p_result) => void
): ChildProcess {
	const reportPath = path.join(projectDefinition.project_disk_path, 'nextpnr_report.json');
	try {
		if (!fs.existsSync(reportPath) || !fs.statSync(reportPath).isFile()) {
			throw new Error('nextpnr report not found. Run Place & Route before opening the report.');
		}

		const report = fs.readFileSync(reportPath, 'utf8');
		const parsed = JSON.parse(report) as unknown;
		if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
			throw new Error('nextpnr report must be a JSON object. Run Place & Route again.');
		}

		setTimeout(() => callback({
			command: 'nextpnr report',
			stdout: report,
			stderr: '',
			return_value: 0,
			successful: true
		}), 0);
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		toolLogger.appendLine(`[nextpnr] Error: ${message}`);
		setTimeout(() => callback(createErrorResult('nextpnr report', message)), 0);
	}
	return {} as ChildProcess;
}

export function runNextpnrPack(
	projectDefinition: t_project_definition,
	toolLogger: LoggerBase,
	callback: (result: p_result) => void
): ChildProcess {
	try {
		const targetFamily = projectDefinition.config.tools.nextpnr.target_family;
		const outputExtension = BITSTREAM_EXTENSION[targetFamily];

		if (outputExtension === undefined) {
			throw new Error('Bitstream generation is not supported for the generic target family.');
		}

		const inputPath = path.join(projectDefinition.project_disk_path, `nextpnr_out.${PNR_EXTENSION[targetFamily]}`);
		if (!fs.existsSync(inputPath) || !fs.statSync(inputPath).isFile()) {
			throw new Error(`Place & Route output not found (${inputPath}). Run Place & Route first.`);
		}

		const outputPath = path.join(projectDefinition.project_disk_path, `nextpnr_out.${outputExtension}`);
		const args = buildPackArgs(
			targetFamily,
			inputPath,
			outputPath,
			projectDefinition.config.tools.nextpnr.gowin_family
		);
		const binary = getPackerBinary(projectDefinition.config.tools.nextpnr);

		return executeBinary(binary, args, projectDefinition.project_disk_path, (result: p_result) => {
			if (result.successful) {
				toolLogger.appendLine(`[nextpnr] Bitstream generated: ${outputPath}`);
			}
			callback(result);
		}, toolLogger);
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return reportError('nextpnr pack', message, callback, toolLogger);
	}
}
