import React, { useState } from 'react';
import {
  BookOpen,
  FileText,
  HardDrive,
  Keyboard,
  Scale,
  Users,
  Utensils,
  X,
} from 'lucide-react';
import { HelpLanguage } from '../types/bnis';

interface HelpGuideModalProps {
  language: HelpLanguage;
  onChangeLanguage: (lang: HelpLanguage) => void;
  onClose: () => void;
}

type HelpTab = 'start' | 'encoding' | 'weighing' | 'feeding' | 'reports' | 'safety';

export const HelpGuideModal: React.FC<HelpGuideModalProps> = ({
  language,
  onChangeLanguage,
  onClose,
}) => {
  const [tab, setTab] = useState<HelpTab>('start');
  const isTl = language === 'tl';

  const tabs: { id: HelpTab; labelEn: string; labelTl: string; icon: React.ReactNode }[] = [
    { id: 'start', labelEn: 'Quick Start', labelTl: 'Pagsisimula', icon: <BookOpen className="w-4 h-4" /> },
    { id: 'encoding', labelEn: 'Encoding & Batch', labelTl: 'Pag-encode at Batch', icon: <Users className="w-4 h-4" /> },
    { id: 'weighing', labelEn: 'Weighing & Recovery', labelTl: 'Timbang at Pagbawi', icon: <Scale className="w-4 h-4" /> },
    { id: 'feeding', labelEn: '120-Day Feeding', labelTl: '120-Araw na Pagkain', icon: <Utensils className="w-4 h-4" /> },
    { id: 'reports', labelEn: 'PDF & LGU Reports', labelTl: 'PDF at Ulat ng LGU', icon: <FileText className="w-4 h-4" /> },
    { id: 'safety', labelEn: 'Backup & Shortcuts', labelTl: 'Backup at Shortcuts', icon: <HardDrive className="w-4 h-4" /> },
  ];

  return (
    <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-[#19202C] border border-[#CBD5E4] dark:border-[#2D394D] rounded-xl w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#CBD5E4] dark:border-[#2D394D] flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#2962B2] dark:text-[#8FB8FF]">
              {isTl ? 'Gabay ng CDW / SNP Worker · 100% Offline' : 'CDW / SNP Worker Field Manual · 100% Offline'}
            </p>
            <h2 className="text-lg font-bold text-[#141923] dark:text-[#F4F7FC]">
              {isTl ? 'BNIS Intake Quick-Start Help Guide (Tagalog)' : 'BNIS Intake Quick-Start Help Guide (English)'}
            </h2>
          </div>

          <div className="flex items-center gap-2">
            {/* Bilingual Toggle */}
            <div className="inline-flex rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] overflow-hidden text-xs font-semibold">
              <button
                type="button"
                onClick={() => onChangeLanguage('en')}
                className={`px-3 py-1.5 cursor-pointer transition-colors ${
                  !isTl
                    ? 'bg-[#2962B2] text-white'
                    : 'bg-white dark:bg-[#141A24] text-[#4B5669] dark:text-[#A3B0C5]'
                }`}
              >
                English
              </button>
              <button
                type="button"
                onClick={() => onChangeLanguage('tl')}
                className={`px-3 py-1.5 cursor-pointer transition-colors ${
                  isTl
                    ? 'bg-[#2962B2] text-white'
                    : 'bg-white dark:bg-[#141A24] text-[#4B5669] dark:text-[#A3B0C5]'
                }`}
              >
                Tagalog
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-[#4B5669] hover:bg-[#F2F5FA] dark:hover:bg-[#222B3B] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex flex-col md:flex-row flex-1 overflow-hidden">
          {/* Left Tabs */}
          <nav className="md:w-56 border-b md:border-b-0 md:border-r border-[#CBD5E4] dark:border-[#2D394D] p-3 flex md:flex-col gap-1 overflow-x-auto bg-[#F6F9FD] dark:bg-[#141A24] shrink-0">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  tab === t.id
                    ? 'bg-[#2962B2] text-white'
                    : 'text-[#4B5669] dark:text-[#A3B0C5] hover:bg-[#EBF2FC] dark:hover:bg-[#222B3B]'
                }`}
              >
                {t.icon}
                {isTl ? t.labelTl : t.labelEn}
              </button>
            ))}
          </nav>

          {/* Right Content */}
          <div className="flex-1 p-5 overflow-y-auto space-y-4 text-sm text-[#141923] dark:text-[#F4F7FC]">
            {tab === 'start' && (
              <>
                <h3 className="text-base font-bold">
                  {isTl ? '1. Paano Magsimula sa BNIS Intake' : '1. Getting Started with BNIS Intake'}
                </h3>
                <ol className="list-decimal pl-5 space-y-2.5 text-[#4B5669] dark:text-[#A3B0C5]">
                  <li>
                    <strong className="text-[#141923] dark:text-[#F4F7FC]">
                      {isTl ? 'Gumawa ng CDC / SNP Center:' : 'Create Your CDC / SNP Center:'}
                    </strong>{' '}
                    {isTl
                      ? 'Sa Dashboard, i-click ang "Add Center", piliin ang Province at City/Municipality sa Region XII, at ilagay ang pangalan ng CDC/SNP at mga Signatories (pwedeng i-edit ang role tulad ng Punong Barangay o C/MSWDO).'
                      : 'On the Dashboard, click "Add Center", select your Region XII Province and City/Municipality, enter facility details, and customize your signatory names and titles.'}
                  </li>
                  <li>
                    <strong className="text-[#141923] dark:text-[#F4F7FC]">
                      {isTl ? 'I-upload ang Logo ng LGU (Isang Beses Lang):' : 'Upload Your LGU Official Seal (One-Time Setup):'}
                    </strong>{' '}
                    {isTl
                      ? 'Pumunta sa "Backup & Security" sa kaliwang menu at i-upload ang LGU seal. Awtomatiko itong lalabas kasama ang Batang Nutri-Care at Bagong Pilipinas logo sa lahat ng PDF at Child QR IDs.'
                      : 'Open "Backup & Security" in the sidebar to upload your LGU seal. It automatically prints alongside Batang Nutri-Care and Bagong Pilipinas on all PDFs and Student QR ID Cards.'}
                  </li>
                  <li>
                    <strong className="text-[#141923] dark:text-[#F4F7FC]">
                      {isTl ? '100% Offline ang Lahat ng Data:' : '100% Offline Local Storage:'}
                    </strong>{' '}
                    {isTl
                      ? 'Hindi kailangan ng internet habang nag-e-encode. Naka-save nang ligtas sa computer mo ang lahat ng records kahit mag-update ng bagong version.'
                      : 'No internet is required while encoding, weighing, tracking daily feeding, or printing PDFs. Your records stay safely stored on your laptop across updates.'}
                  </li>
                </ol>
              </>
            )}

            {tab === 'encoding' && (
              <>
                <h3 className="text-base font-bold">
                  {isTl ? '2. Pag-encode ng Bata at Mabilisang Batch Entry' : '2. Encoding Children & Fast Batch Entry'}
                </h3>
                <div className="space-y-3 text-[#4B5669] dark:text-[#A3B0C5]">
                  <p>
                    <strong className="text-[#141923] dark:text-[#F4F7FC]">
                      {isTl ? 'Full Middle Name Rule:' : 'Strict Full Middle Name Rule:'}
                    </strong>{' '}
                    {isTl
                      ? 'Ipinagbabawal sa DSWD BNIS ang single-letter middle initial (hal. "A."). Isulat ang buong middle name o i-check ang "No Middle Name / N/A".'
                      : 'DSWD BNIS does not allow single-letter middle initials (e.g., "A."). Enter the full middle name or check "No Middle Name / N/A".'}
                  </p>
                  <p>
                    <strong className="text-[#141923] dark:text-[#F4F7FC]">
                      {isTl ? 'Fast Batch Entry (Parang Excel):' : 'Fast Batch Entry (Spreadsheet Mode):'}
                    </strong>{' '}
                    {isTl
                      ? 'Sa loob ng Center Roster, i-click ang "Fast Batch Entry" para mabilis mag-encode gamit ang keyboard (Tab, Enter, at Ctrl+D para kopyahin ang magulang kung magkapatid).'
                      : 'Inside any Center Roster, click "Fast Batch Entry" to encode many children quickly using Tab, Enter (auto-adds rows), and Ctrl+D to copy parent info from the row above for siblings.'}
                  </p>
                  <p>
                    <strong className="text-[#141923] dark:text-[#F4F7FC]">
                      {isTl ? 'Cross-Center Duplicate & PhilSys PSN Detector:' : 'Cross-Center Duplicate & PhilSys PSN Detector:'}
                    </strong>{' '}
                    {isTl
                      ? 'Awtomatikong nagbababala ang app kapag kapareho ang PhilSys PSN o Pangalan + Birthday sa ibang center para maiwasan ang double-counting.'
                      : 'The app automatically flags matching Child PhilSys PSNs, exact Name + DOB, or close spelling matches across all centers to prevent double-counting.'}
                  </p>
                </div>
              </>
            )}

            {tab === 'weighing' && (
              <>
                <h3 className="text-base font-bold">
                  {isTl ? '3. Pagtimbang (Baseline → 90d → 180d) at RHU Referral' : '3. Weighing (Baseline → 90d → 180d) & RHU Referrals'}
                </h3>
                <div className="space-y-3 text-[#4B5669] dark:text-[#A3B0C5]">
                  <p>
                    <strong className="text-[#141923] dark:text-[#F4F7FC]">
                      {isTl ? 'Batch Weighing at QR Scanner:' : 'Batch Weighing & QR Scanner:'}
                    </strong>{' '}
                    {isTl
                      ? 'Gamitin ang "Batch Weighing" para mabilis ilagay ang Height (cm) at Weight (kg) ng buong klase, o i-scan ang Student QR ID card para diretsong lumabas ang record ng bata.'
                      : 'Use "Batch Weighing" to encode Height (cm) and Weight (kg) for the entire center on one screen, or scan a printed Student QR ID card to jump straight to that child.'}
                  </p>
                  <p>
                    <strong className="text-[#141923] dark:text-[#F4F7FC]">
                      {isTl ? 'Recovery Charts & RHU Follow-Up:' : 'Recovery Charts & RHU Follow-Up:'}
                    </strong>{' '}
                    {isTl
                      ? 'Buksan ang "Recovery & Referrals" sa Center Roster para makita ang Baseline → 180d recovery graph, maglagay ng RHU/BHS referral notes, at mag-print ng Individual Child Growth Card.'
                      : 'Open "Recovery & Referrals" from the Center Roster to inspect Baseline → 180d WHO recovery charts, log RHU/BHS referral dates and notes, and print Individual Child Growth Cards.'}
                  </p>
                </div>
              </>
            )}

            {tab === 'feeding' && (
              <>
                <h3 className="text-base font-bold">
                  {isTl ? '4. 120-Araw na Daily Feeding Attendance' : '4. 120-Day Daily Feeding Attendance Tracker'}
                </h3>
                <div className="space-y-3 text-[#4B5669] dark:text-[#A3B0C5]">
                  <p>
                    {isTl
                      ? 'Sa loob ng Center Roster, i-click ang "Feeding Attendance". Piliin ang petsa at uri ng pagkain (Hotmeal and Milk, Hotmeal Only, o Milk Only), at pindutin ang "Mark All Active Present" — tapos i-uncheck na lang ang mga absent.'
                      : 'Inside any Center Roster, click "Feeding Attendance". Pick the date and meal served, click "Mark All Active Present", then simply toggle off any absent children.'}
                  </p>
                  <p>
                    {isTl
                      ? 'Awtomatikong binibilang ang Day X / 120 at kabuuang meals served, at pwedeng mag-print ng Monthly o Full-Cycle Attendance Summary PDF na may opisyal na letterhead.'
                      : 'The tracker counts Day X / 120 and total meals served per child automatically, and generates an official Monthly or Full-Cycle Feeding Attendance PDF ready for signatures.'}
                  </p>
                </div>
              </>
            )}

            {tab === 'reports' && (
              <>
                <h3 className="text-base font-bold">
                  {isTl ? '5. Pag-print ng PDF, QR IDs, Growth Cards at LGU Reports' : '5. Printing PDFs, Growth Cards & LGU Consolidated Reports'}
                </h3>
                <div className="space-y-3 text-[#4B5669] dark:text-[#A3B0C5]">
                  <p>
                    <strong className="text-[#141923] dark:text-[#F4F7FC]">
                      {isTl ? 'Document Studio (8 Opisyal na PDF):' : 'Document Studio (8 Official PDF Templates):'}
                    </strong>{' '}
                    {isTl
                      ? 'Kabilang dito ang Original, Additional, Replacement, Drop Out Masterlists, WHO Summary, At-Risk Referral Slip, Student QR ID Cards, at ang bagong 2-up Individual Child Growth Cards.'
                      : 'Includes Original, Additional, Replacement, and Drop Out Masterlists, WHO Summary, At-Risk Referral Slip, Student QR ID Cards, and 2-up Individual Child Growth & Referral Cards.'}
                  </p>
                  <p>
                    <strong className="text-[#141923] dark:text-[#F4F7FC]">
                      {isTl ? 'LGU-Wide Consolidated Reports:' : 'LGU-Wide Consolidated Reports:'}
                    </strong>{' '}
                    {isTl
                      ? 'Pumunta sa "LGU Reports" sa sidebar para pagsama-samahin ang lahat ng CDC at SNP centers sa inyong bayan/lungsod at mag-export ng iisang Consolidated PDF at Excel (.xlsx).'
                      : 'Open "LGU Reports" in the sidebar to aggregate all CDC and SNP centers across your municipality/city and export a single Consolidated LGU PDF or 4-tab Excel workbook.'}
                  </p>
                  <p>
                    <strong className="text-[#141923] dark:text-[#F4F7FC]">
                      {isTl ? 'Roll-Forward sa Susunod na Taon (CY 2027):' : 'One-Click Roll-Forward to Next Cycle Year:'}
                    </strong>{' '}
                    {isTl
                      ? 'Sa Dashboard, i-click ang "Roll Forward" sa center card para kopyahin ang continuing children sa susunod na cycle year nang hindi binubura ang CY 2026 archive.'
                      : 'On the Dashboard, click "Roll Forward" on any center card to copy continuing children into the next cycle year with cleared weighings while keeping CY 2026 archived.'}
                  </p>
                </div>
              </>
            )}

            {tab === 'safety' && (
              <>
                <h3 className="text-base font-bold flex items-center gap-2">
                  <Keyboard className="w-4 h-4 text-[#2962B2] dark:text-[#8FB8FF]" />
                  {isTl ? '6. Backup, Undo, Updates at Keyboard Shortcuts' : '6. Backups, Undo, Auto-Updates & Keyboard Shortcuts'}
                </h3>
                <div className="space-y-3 text-[#4B5669] dark:text-[#A3B0C5]">
                  <p>
                    <strong className="text-[#141923] dark:text-[#F4F7FC]">
                      {isTl ? '7-Day Backup Reminder:' : 'Automatic 7-Day Backup Reminder:'}
                    </strong>{' '}
                    {isTl
                      ? 'Magpapaalala ang app tuwing 7 araw kung wala pang bagong JSON backup. I-click lang ang "Export Backup Now" at i-save sa USB flash drive.'
                      : 'If 7 or more days pass without a JSON backup, a quiet top banner offers 1-click USB backup export.'}
                  </p>
                  <p>
                    <strong className="text-[#141923] dark:text-[#F4F7FC]">
                      {isTl ? '8-Second Undo Toast:' : '8-Second Undo Toast:'}
                    </strong>{' '}
                    {isTl
                      ? 'Kapag aksidenteng na-delete ang isang bata o nailipat ng listahan (hal. napunta sa Drop Out), pindutin lang ang "Undo" button sa ibaba sa loob ng 8 segundo para maibalik agad.'
                      : 'If you accidentally delete a child or switch their beneficiary list, click "Undo" in the bottom toast within 8 seconds to restore immediately.'}
                  </p>
                  <p>
                    <strong className="text-[#141923] dark:text-[#F4F7FC]">
                      {isTl ? 'Auto-Check for Updates:' : 'Silent Startup Update Check:'}
                    </strong>{' '}
                    {isTl
                      ? 'Kapag may internet ang PC, tahimik na tinitingnan ng app kung may bagong release sa GitHub at iilaw ang version button sa itaas. Hindi mabubura ang data mo kapag nag-update.'
                      : 'When online, the app silently checks GitHub Releases once every 6 hours and highlights the top version badge when a newer installer is ready—zero data loss on upgrade.'}
                  </p>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
