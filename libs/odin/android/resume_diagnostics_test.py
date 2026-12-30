import contextlib
import io
import unittest
from unittest.mock import Mock

from resume_diagnostics import event_facts, process_facts, save_log


class EpochLogTest(unittest.TestCase):
    def test_process_log_keeps_padded_pixora_and_sdl_lines(self):
        output = "\n".join((
            "--------- beginning of main",
            "  1798616113.192   912  1156 I SDL/APP : Pixora frame=1 swap=1",
            "  1798616113.196   912   912 V SDL     : onDestroy()",
            "  1798616113.198   912   912 I PixoraDiagnostics: Pixora activity destroy instance=1 "
            "isFinishing=false isChangingConfigurations=true",
            "  1798616113.200   912   912 I SDL     : unrelated message",
        ))
        self.assertEqual(list(process_facts(output)), [
            "1798616113.192 Pixora frame=1 swap=1",
            "1798616113.196 onDestroy()",
            "1798616113.198 Pixora activity destroy instance=1 isFinishing=false isChangingConfigurations=true",
        ])

    def test_event_log_keeps_padded_matching_component_and_config_mask(self):
        component = "dev.visomi.pixora.harbor/dev.visomi.pixora.android.GameActivity"
        output = "\n".join((
            f"  1798616113.190   640  1833 I wm_relaunch_activity: [0,27119452,42,{component},1000]",
            f"  1798616113.191   640  1833 I wm_destroy_activity: [0,27119452,42,{component},finish-imm]",
            f"  1798616113.192   640  1833 I wm_finish_activity: [0,18141,9,other.{component},app-request]",
        ))
        self.assertEqual(list(event_facts(output, component)), [
            f"1798616113.190 wm_relaunch_activity {component} config_mask=0x1000",
            f"1798616113.191 wm_destroy_activity {component} finish-imm",
        ])

    def test_unmatched_input_reports_counts_in_file_and_console(self):
        path = Mock(stem="workbench-process")
        console = io.StringIO()
        with contextlib.redirect_stdout(console):
            save_log(path, 3, [], 10)
        counts = "raw_lines=3 matched_lines=0 saved_lines=0"
        path.write_text.assert_called_once_with(f"{counts}\n", encoding="utf-8")
        self.assertEqual(console.getvalue(), f"workbench-process: {counts}\n")
