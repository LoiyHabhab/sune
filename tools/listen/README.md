# Making `src/listen/words.bin`

A small network that hears "next", "back", "repeat" and "stop". Python with `sherpa-onnx<1.13 numpy scipy soundfile jax optax`.

1. Unpack [Speech Commands v2](https://storage.googleapis.com/download.tensorflow.org/data/speech_commands_v0.02.tar.gz) into `sc/`, and the Piper voices `en_US-libritts_r-medium`, `en_GB-vctk-medium`, `en_US-arctic-medium` and `en_US-l2arctic-medium` from the [sherpa-onnx releases](https://github.com/k2-fsa/sherpa-onnx/releases/tag/tts-models) into `dl/t/`.
2. `python synth.py N` for N = 0 to 3 speaks the words, similar words and short sentences in about a thousand voices.
3. `python gendata.py N proxy 3500` and `python gendata.py N final 5000` for N = 0 to 3 mix them into streams with rooms, noise, phone microphones and cube clicks.
4. `python train.py proxy 700 "" 2500`, then `python train.py final 900 m_proxy.pkl 2800`.
5. `python export.py m_final.pkl ../../src/listen/words.bin`

`score.py` measures a trained network on real people it never heard. "six", "bed" and "yes" are learned from synthetic voices only, so their score on real recordings shows how well words without real recordings carry over.

## Credits

- Speech Commands, Pete Warden, 2018, CC BY 4.0
- Voices trained on LibriTTS-R (CC BY 4.0), VCTK (CC BY 4.0), CMU ARCTIC, and L2-ARCTIC (CC BY-NC 4.0, so `words.bin` is for non-commercial use)
