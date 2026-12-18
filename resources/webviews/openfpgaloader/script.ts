import {
    provideVSCodeDesignSystem,
    vsCodeCheckbox,
    vsCodeTextField
} from "@vscode/webview-ui-toolkit";

provideVSCodeDesignSystem().register(
    vsCodeTextField(),
    vsCodeCheckbox()
);

type Option = { label: string, value: string };

type ToolkitTextField = HTMLElement & { value: string };
type ToolkitCheckbox = HTMLElement & { checked: boolean };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
declare function acquireVsCodeApi(): { postMessage(message: any): void };

const vscode = acquireVsCodeApi();

// Elements
const btnDetect = document.getElementById('btn-detect') as HTMLButtonElement;
const btnRefresh = document.getElementById('btn-refresh') as HTMLButtonElement;
const selectDevice = document.getElementById('select-device') as HTMLSelectElement;
const selectBoard = document.getElementById('select-board') as HTMLSelectElement;
const bitstreamFile = document.getElementById('bitstream-file') as ToolkitTextField;
const btnSelectFile = document.getElementById('btn-select-file') as HTMLButtonElement;
const btnProgram = document.getElementById('btn-program') as HTMLButtonElement;
const progressBar = document.getElementById('progress-bar') as HTMLDivElement;
const progressText = document.getElementById('progress-text') as HTMLSpanElement;
const statusArea = document.getElementById('status-area') as HTMLDivElement;
const frequencyInput = document.getElementById('frequency-input') as ToolkitTextField;
const verboseCheckbox = document.getElementById('verbose-checkbox') as ToolkitCheckbox;
const verifyCheckbox = document.getElementById('verify-checkbox') as ToolkitCheckbox;

let programming = false;

// Event listeners
btnDetect.addEventListener('click', () => {
    updateStatus('Detecting devices...', 'info');
    vscode.postMessage({ command: 'detect' });
});

btnRefresh.addEventListener('click', () => {
    updateStatus('Refreshing...', 'info');
    vscode.postMessage({ command: 'refresh' });
});

btnSelectFile.addEventListener('click', () => {
    vscode.postMessage({ command: 'open_file_dialog' });
});

selectDevice.addEventListener('change', () => {
    vscode.postMessage({ command: 'list_boards', device: selectDevice.value || undefined });
});

selectBoard.addEventListener('change', checkReady);
bitstreamFile.addEventListener('input', checkReady);

btnProgram.addEventListener('click', () => {
    const frequencyText = frequencyInput.value.trim();
    const frequency = frequencyText === '' ? undefined : Number(frequencyText);

    if (frequency !== undefined && (!Number.isFinite(frequency) || frequency <= 0)) {
        updateStatus('JTAG frequency must be a positive number.', 'error');
        return;
    }

    programming = true;
    checkReady();
    updateProgress(0);
    updateStatus('Programming...', 'info');

    vscode.postMessage({
        command: 'program',
        device: selectDevice.value || undefined,
        board: selectBoard.value,
        filePath: bitstreamFile.value.trim(),
        options: {
            frequency,
            verbose: verboseCheckbox.checked,
            verify: verifyCheckbox.checked
        }
    });
});

// Messages from the extension
window.addEventListener('message', event => {
    const message = event.data;
    switch (message.command) {
        case 'update-devices':
            fillSelect(selectDevice, message.devices, 'Any device');
            break;
        case 'update-boards':
            fillSelect(selectBoard, message.boards, 'Select a board');
            updateStatus(`${message.boards.length} boards available.`, 'info');
            break;
        case 'progress':
            updateProgress(message.percent);
            break;
        case 'status':
            updateStatus(message.message, message.type);
            break;
        case 'file_selected':
            bitstreamFile.value = message.path;
            checkReady();
            break;
        case 'done':
            programming = false;
            checkReady();
            break;
    }
});

function fillSelect(select: HTMLSelectElement, options: Option[], placeholder: string) {
    const previous = select.value;
    select.replaceChildren();

    const empty = document.createElement('option');
    empty.value = '';
    empty.textContent = placeholder;
    select.appendChild(empty);

    for (const item of options) {
        const option = document.createElement('option');
        option.value = item.value;
        option.textContent = item.label;
        select.appendChild(option);
    }

    if (options.some(item => item.value === previous)) {
        select.value = previous;
    }
    checkReady();
}

function updateProgress(percent: number) {
    const value = Math.max(0, Math.min(100, percent));
    progressBar.style.width = `${value}%`;
    progressText.textContent = `${Math.round(value)}%`;
}

function updateStatus(message: string, type: string) {
    statusArea.textContent = message;
    statusArea.className = `alert alert-${type}`;
}

function checkReady() {
    const isBoardSelected = selectBoard.value !== '';
    const isFileEntered = bitstreamFile.value.trim() !== '';

    btnProgram.disabled = programming || !(isBoardSelected && isFileEntered);
}

// The board list does not depend on the detection, so load it right away
vscode.postMessage({ command: 'list_boards' });
