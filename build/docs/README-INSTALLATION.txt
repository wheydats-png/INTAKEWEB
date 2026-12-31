BNIS INTAKE — INSTALLATION, FILE LOCATIONS & UNINSTALL GUIDE
====================================================================

1. FINDING INSTALLED FILES ("Open file location")
   - Right-click the "BNIS Intake (DSWD XII)" Desktop or Start Menu icon
     and select "Open file location".
   - Inside the installation directory you will find:
     * BNIS Intake.exe              — Main desktop executable
     * Uninstall BNIS Intake.exe    — Official Windows Uninstaller
     * resources\app.asar           — Protected application package archive
     * resources\licenses\          — Software licenses & security docs
     * LICENSE.txt                  — Official agency software license
     * THIRD-PARTY-LICENSES.txt     — Open-source component licenses
     * SECURITY-AND-ENCRYPTION.txt  — AES-256-GCM encryption specification

   You can also right-click anywhere inside the running app and choose
   "System & File Location" -> "Open App Install Folder" or "Open Resources Folder".

2. ENCRYPTED DATABASE LOCATION (PROTECTED ACROSS UPDATES & UNINSTALL)
   - Location: %APPDATA%\BNISIntake\
   - Files:
     * bnis-intake.db   — AES-256-GCM encrypted SQLite database
     * .vault.key       — Windows DPAPI sealed 256-bit keyfile

3. UNINSTALLING BNIS INTAKE
   - Method A: Open Windows Settings -> Apps -> Installed Apps ->
     "BNIS Intake (DSWD XII SFP CY 2026)" -> Uninstall.
   - Method B: Open Start Menu -> DSWD Region XII -> Uninstall BNIS Intake.
   - Method C: Double-click "Uninstall BNIS Intake.exe" in the install folder.
   - Method D: Inside the app, go to Settings & Security -> Installed Package
     -> Launch Windows Uninstaller.

   NOTE: Uninstalling the program preserves your encrypted database in
   %APPDATA%\BNISIntake\ so beneficiary records are never lost accidentally.
