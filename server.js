const express = require('express');
const twilio = require('twilio');
const app = express();

app.use(express.urlencoded({ extended: false }));
app.use(express.json());

// ===== CONFIGURAÇÕES (via variáveis de ambiente) =====
const ACCOUNT_SID = process.env.TWILIO_ACCOUNT_SID;
const AUTH_TOKEN  = process.env.TWILIO_AUTH_TOKEN;
const DESTINO     = process.env.DESTINO_CELULAR || '+5511941800686';

// URLs dos áudios hospedados
const AUDIO_BOAS_VINDAS = 'https://files.manuscdn.com/user_upload_by_module/session_file/310419663030665235/wTUyCxLCDMtAQomg.mp3';
const AUDIO_MENU        = 'https://files.manuscdn.com/user_upload_by_module/session_file/310419663030665235/QmhQXWxPlQwTGNtt.mp3';

const VoiceResponse = twilio.twiml.VoiceResponse;

// ===== ROTA PRINCIPAL — Atendimento inicial =====
app.post('/voice', (req, res) => {
  const twiml = new VoiceResponse();

  // Reproduz áudio de boas-vindas
  twiml.play(AUDIO_BOAS_VINDAS);

  // Aguarda 1s e exibe o menu
  const gather = twiml.gather({
    numDigits: '1',
    action: '/menu',
    method: 'POST',
    timeout: 10,
    finishOnKey: '',
  });

  gather.play(AUDIO_MENU);

  // Se não digitar nada em 10s, repete (máx 3 vezes via redirect)
  twiml.redirect('/voice-retry');

  res.type('text/xml');
  res.send(twiml.toString());
});

// ===== ROTA DE RETENÇÃO (sem resposta) =====
let retryCount = {};

app.post('/voice-retry', (req, res) => {
  const callSid = req.body.CallSid || 'unknown';
  retryCount[callSid] = (retryCount[callSid] || 0) + 1;

  const twiml = new VoiceResponse();

  if (retryCount[callSid] >= 3) {
    // Após 3 tentativas sem resposta, encerra
    delete retryCount[callSid];
    twiml.say({ language: 'pt-BR', voice: 'Polly.Camila' },
      'Não identificamos nenhuma opção selecionada. Obrigada por ligar para o Mercado Pago. Até logo!');
    twiml.hangup();
  } else {
    // Repete o menu
    const gather = twiml.gather({
      numDigits: '1',
      action: '/menu',
      method: 'POST',
      timeout: 10,
      finishOnKey: '',
    });
    gather.play(AUDIO_MENU);
    twiml.redirect('/voice-retry');
  }

  res.type('text/xml');
  res.send(twiml.toString());
});

// ===== ROTA DO MENU — Processa a opção digitada =====
app.post('/menu', (req, res) => {
  const digit = req.body.Digits;
  const callSid = req.body.CallSid || 'unknown';
  delete retryCount[callSid]; // Limpa contador ao receber resposta

  const twiml = new VoiceResponse();

  const mensagens = {
    '1': 'Você selecionou perda, furto ou roubo do cartão. Transferindo para um atendente especializado. Por favor, aguarde.',
    '2': 'Você selecionou contestação de lançamentos e cobranças indevidas. Transferindo para um atendente especializado. Por favor, aguarde.',
    '3': 'Você selecionou dúvidas sobre Pix, transferências e pagamentos. Transferindo para um atendente especializado. Por favor, aguarde.',
    '4': 'Você selecionou empréstimos e crédito pessoal. Transferindo para um atendente especializado. Por favor, aguarde.',
    '5': 'Você selecionou problemas com conta bloqueada ou acesso negado. Transferindo para um atendente especializado. Por favor, aguarde.',
    '6': 'Você selecionou segunda via de cartão e dados cadastrais. Transferindo para um atendente especializado. Por favor, aguarde.',
    '7': 'Transferindo para um atendente. Por favor, aguarde um momento.',
  };

  if (digit === '0') {
    // Repete o menu
    const gather = twiml.gather({
      numDigits: '1',
      action: '/menu',
      method: 'POST',
      timeout: 10,
      finishOnKey: '',
    });
    gather.play(AUDIO_MENU);
    twiml.redirect('/voice-retry');
  } else if (mensagens[digit]) {
    // Informa a opção selecionada e transfere
    twiml.say({ language: 'pt-BR', voice: 'Polly.Camila' }, mensagens[digit]);
    twiml.dial({
      callerId: req.body.To || DESTINO,
      timeout: 30,
    }).number(DESTINO);
    // Se não atender, deixa mensagem
    twiml.say({ language: 'pt-BR', voice: 'Polly.Camila' },
      'No momento todos os nossos atendentes estão ocupados. Por favor, tente novamente em alguns instantes. Obrigada!');
  } else {
    // Opção inválida
    twiml.say({ language: 'pt-BR', voice: 'Polly.Camila' },
      'Opção inválida. Por favor, ouça as opções e tente novamente.');
    const gather = twiml.gather({
      numDigits: '1',
      action: '/menu',
      method: 'POST',
      timeout: 10,
      finishOnKey: '',
    });
    gather.play(AUDIO_MENU);
    twiml.redirect('/voice-retry');
  }

  res.type('text/xml');
  res.send(twiml.toString());
});

// ===== HEALTH CHECK =====
app.get('/', (req, res) => {
  res.json({ status: 'URA Mercado Pago online', timestamp: new Date().toISOString() });
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => {
  console.log(`✅ Servidor URA rodando na porta ${PORT}`);
});
