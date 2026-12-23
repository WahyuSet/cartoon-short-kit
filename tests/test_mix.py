import json
import os
import sys
import tempfile
import unittest
import numpy as np

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "kit", "tools")))
import dsp
import mix


class TestMix(unittest.TestCase):
    def _make_stems(self, td: str):
        dur = 3.0
        n = dsp.ns(dur)
        t = np.arange(n) / dsp.SR

        # Voice active at [0.2..1.2] and [2.0..2.8], silent gap at [1.2..2.0]
        v = np.zeros(n, dtype=np.float64)
        mask = ((t >= 0.2) & (t <= 1.2)) | ((t >= 2.0) & (t <= 2.8))
        v[mask] = 0.25 * np.sin(2 * np.pi * 220 * t[mask])

        # Stereo music with distinct L/R frequencies
        mL = 0.20 * np.sin(2 * np.pi * 330 * t)
        mR = 0.10 * np.sin(2 * np.pi * 440 * t)
        m_st = np.vstack([mL, mR])

        # Mono music
        m_mono = 0.20 * np.sin(2 * np.pi * 330 * t)

        # Short SFX hit at 1.5 s
        sfx = np.zeros(n, dtype=np.float64)
        s_mask = (t >= 1.45) & (t <= 1.75)
        sfx[s_mask] = 0.40 * np.sin(2 * np.pi * 180 * t[s_mask])

        v_path = os.path.join(td, "voice.wav")
        m_mono_path = os.path.join(td, "music_mono.wav")
        m_st_path = os.path.join(td, "music_stereo.wav")
        sfx_path = os.path.join(td, "sfx.wav")
        words_path = os.path.join(td, "words.json")

        mix.write_pcm(v_path, v[None, :], bits=16)
        mix.write_pcm(m_mono_path, m_mono[None, :], bits=16)
        mix.write_pcm(m_st_path, m_st, bits=24)
        mix.write_pcm(sfx_path, sfx[None, :], bits=16)
        with open(words_path, "w", encoding="utf-8") as f:
            json.dump([
                {"w": "halo", "s": 0.2, "e": 1.2},
                {"w": "dunia", "s": 2.0, "e": 2.8},
            ], f)
        return v_path, m_mono_path, m_st_path, sfx_path, words_path

    def test_legacy_flat_mono_ratio(self):
        with tempfile.TemporaryDirectory() as td:
            v_p, m_p, _, s_p, _ = self._make_stems(td)
            out_p = os.path.join(td, "mix_raw.wav")
            rc = mix.main([v_p, m_p, s_p, out_p])
            self.assertEqual(rc, 0)
            y, sr = dsp.read_wav(out_p)
            self.assertEqual(sr, 48000)
            self.assertEqual(y.shape[0], 1)
            self.assertLessEqual(float(np.max(np.abs(y))), 0.99)

    def test_stereo_preservation_ducking_and_master_true_peak(self):
        with tempfile.TemporaryDirectory() as td:
            v_p, _, m_st_p, s_p, w_p = self._make_stems(td)
            out_flat = os.path.join(td, "flat_st.wav")
            out_duck = os.path.join(td, "duck_st.wav")
            out_master = os.path.join(td, "master.wav")
            rep_p = os.path.join(td, "cues.md")

            self.assertEqual(mix.main([v_p, m_st_p, s_p, out_flat]), 0)
            y_flat, _ = dsp.read_wav(out_flat)
            self.assertEqual(y_flat.shape[0], 2)
            # Stereo channels remain distinct (L != R)
            self.assertGreater(float(np.mean(np.abs(y_flat[0] - y_flat[1]))), 0.01)

            self.assertEqual(mix.main([v_p, m_st_p, s_p, out_duck, "--duck", w_p, "--duck-db", "-6.0"]), 0)
            y_duck, _ = dsp.read_wav(out_duck)
            # During speech window [0.4..1.0], L-R difference (pure stereo music) is noticeably quieter when ducked
            sl = slice(dsp.ns(0.4), dsp.ns(1.0))
            diff_flat = float(np.sqrt(np.mean((y_flat[0, sl] - y_flat[1, sl]) ** 2)))
            diff_duck = float(np.sqrt(np.mean((y_duck[0, sl] - y_duck[1, sl]) ** 2)))
            self.assertLess(diff_duck, diff_flat * 0.7)

            self.assertEqual(mix.main([v_p, m_st_p, s_p, out_master, "--duck", w_p, "--master", "--lufs", "-14.0", "--ceil", "-1.2", "--report", rep_p]), 0)
            y_m, sr = dsp.read_wav(out_master)
            self.assertEqual(sr, 48000)
            self.assertEqual(y_m.shape[0], 2)
            self.assertLessEqual(dsp.true_peak(y_m), -1.0)
            self.assertTrue(os.path.exists(rep_p))

    def test_dsp_wav_sfx_loader_resamples_pitches_and_places(self):
        import wave

        with tempfile.TemporaryDirectory() as td:
            kit_sfx = os.path.join(td, "kit_sfx")
            proj_dir = os.path.join(td, "proj")
            local_sfx = os.path.join(proj_dir, "sfx")
            os.makedirs(kit_sfx)
            os.makedirs(local_sfx)

            # Write a 22050 Hz 16-bit mono WAV in kit_sfx (0.20 s burst surrounded by silence)
            sr_in = 22050
            n_in = int(0.20 * sr_in)
            t_in = np.arange(n_in) / sr_in
            sig = np.zeros(n_in, dtype=np.float64)
            sig[int(0.05 * sr_in):int(0.15 * sr_in)] = 0.5 * np.sin(2 * np.pi * 660 * t_in[int(0.05 * sr_in):int(0.15 * sr_in)])
            kit_pop = os.path.join(kit_sfx, "pop.wav")
            with wave.open(kit_pop, "wb") as w:
                w.setnchannels(1)
                w.setsampwidth(2)
                w.setframerate(sr_in)
                w.writeframes(np.clip(np.round(sig * 32767.0), -32768, 32767).astype("<i2").tobytes())

            # Write a distinct 48000 Hz sample in local_sfx to test priority override via .kitroot
            kit_root = os.path.join(td, "fake_kit")
            os.makedirs(os.path.join(kit_root, "vendor", "sfx"))
            dsp.write_wav(os.path.join(kit_root, "vendor", "sfx", "ding.wav"), 0.4 * np.sin(2 * np.pi * 880 * dsp.tt(0.1)), bits=16)
            dsp.write_wav(os.path.join(local_sfx, "ding.wav"), 0.8 * np.sin(2 * np.pi * 1000 * dsp.tt(0.1)), bits=16)
            with open(os.path.join(proj_dir, ".kitroot"), "w", encoding="utf-8") as f:
                f.write(kit_root)

            # 1. Resampling 22050 -> 48000 stereo + pitch shift + silence trim
            x = dsp.load_sfx("pop", sfx_dir=kit_sfx)
            self.assertEqual(x.shape[0], 2)
            self.assertAlmostEqual(x.shape[1] / dsp.SR, 0.20, places=2)

            x_hi = dsp.load_sfx("pop", pitch=2.0, sfx_dir=kit_sfx)
            self.assertAlmostEqual(x_hi.shape[1], x.shape[1] / 2, delta=10)

            x_trim = dsp.load_sfx("pop", sfx_dir=kit_sfx, trim_db=-40)
            self.assertLess(x_trim.shape[1], x.shape[1] * 0.7)

            # 2. Place into stereo (with pan) and mono buffers
            st_buf = np.zeros((2, dsp.ns(1.0)), dtype=np.float64)
            dsp.place_sfx(st_buf, "pop", 0.25, gain=0.8, pan_pos=1.0, sfx_dir=kit_sfx)
            self.assertGreater(float(np.max(np.abs(st_buf[1]))), 0.2)
            self.assertLess(float(np.max(np.abs(st_buf[0]))), 1e-6)

            mono_buf = np.zeros(dsp.ns(1.0), dtype=np.float64)
            dsp.place_sfx(mono_buf, "pop", 0.10, gain_db=-6.0, sfx_dir=kit_sfx)
            self.assertGreater(float(np.max(np.abs(mono_buf))), 0.1)

            # 3. Project-local ./sfx overrides <kitroot>/vendor/sfx, and list_sfx finds both
            old_cwd = os.getcwd()
            try:
                os.chdir(proj_dir)
                self.assertIn("ding", dsp.list_sfx())
                d_local = dsp.load_sfx("ding")
                self.assertGreater(float(np.max(np.abs(d_local))), 0.65)
            finally:
                os.chdir(old_cwd)

            # 4. Error handling for missing sample or invalid pitch
            with self.assertRaises(FileNotFoundError):
                dsp.load_sfx("nonexistent_sfx_xyz", sfx_dir=kit_sfx)
            with self.assertRaises(ValueError):
                dsp.load_sfx("pop", pitch=0.0, sfx_dir=kit_sfx)


if __name__ == "__main__":
    unittest.main()
