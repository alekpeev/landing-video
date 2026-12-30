/* подава звука от микрофона на малки парчета; работи извън основната нишка */
registerProcessor('pcm', class extends AudioWorkletProcessor { process(i) { const c = i[0] && i[0][0]; if (c) this.port.postMessage(c.slice(0)); return true } });
