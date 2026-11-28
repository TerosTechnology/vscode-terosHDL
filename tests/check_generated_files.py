import subprocess
import os
import sys

def run_command(command, cwd=None):
    result = subprocess.run(command, shell=True, capture_output=True, text=True, cwd=cwd)
    return result

def main():
    # Files to monitor
    files_to_check = [
        "package.json",
        "src/colibri/config/web_config.html",
        "src/colibri/config/config_web.ts"
    ]

    print("Checking if generated files are consistent...")

    # 1. Run web config generation
    print("Running web config generation...")
    res_web = run_command("python3 src/colibri/config/helpers/generate_web.py")
    if res_web.returncode != 0:
        print(f"Error running web config generation: {res_web.stderr}")
        sys.exit(1)

    # 2. Run package.json generation
    print("Running package.json generation...")
    # We use the command from package.json scripts: "cd auto_package && python3 generate.py"
    # Note: the original 'build-package' uses ./gen.sh which has a weird rm -rf at the end.
    # We'll just use the python command directly to be safe.
    res_pkg = run_command("python3 auto_package/generate.py")
    if res_pkg.returncode != 0:
        print(f"Error running package.json generation: {res_pkg.stderr}")
        sys.exit(1)

    # 3. Check for changes using git diff
    print("Verifying no changes were introduced...")
    diff_cmd = f"git diff --exit-code {' '.join(files_to_check)}"
    res_diff = run_command(diff_cmd)

    if res_diff.returncode != 0:
        print("FAILED: The generation scripts modified the files! This means manual changes were detected.")
        print("Changes detected:")
        print(res_diff.stdout)
        print(res_diff.stderr)
        
        # Restore files
        print("Restoring files to original state...")
        run_command(f"git checkout -- {' '.join(files_to_check)}")
        sys.exit(1)
    else:
        print("SUCCESS: All generated files are consistent with the current state.")
        # Restore files to be clean for the user
        run_command(f"git checkout -- {' '.join(files_to_check)}")

if __name__ == "__main__":
    main()
