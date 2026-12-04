<div align="center">

# Antiliso · Finanças pessoais

**Controle financeiro completo, grátis e privado: seus dados ficam no seu aparelho.**

**A complete, free and private personal finance app. Your data stays on your device.**

[![Baixar / Download](https://img.shields.io/github/v/release/Dokaxz/prumo-antiliso?label=baixar%20%2F%20download&style=for-the-badge&color=ffffff&labelColor=111)](https://github.com/Dokaxz/prumo-antiliso/releases/latest)
![React](https://img.shields.io/badge/React_19-111?style=for-the-badge&logo=react)
![TypeScript](https://img.shields.io/badge/TypeScript-111?style=for-the-badge&logo=typescript)
![PWA](https://img.shields.io/badge/PWA-offline-111?style=for-the-badge)
![Licença MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-111?style=for-the-badge)

<img src="docs/inicio.jpg" alt="Painel inicial do Antiliso com dados de demonstração" width="800">

</div>

Aplicativo completo de controle financeiro ("liso" é quem fica sem dinheiro; o Antiliso é para não ficar), em preto e branco: contas, cartões de crédito com faturas e parcelas, assinaturas, metas, orçamento, investimentos, relatórios e calendário.

- **Cartões de verdade:** fechamento, vencimento, melhor dia de compra, parcelas que caem na fatura certa e limite disponível.
- **Importa o extrato do banco** (OFX ou CSV) sem pedir senha, e não duplica lançamentos.
- **Funciona sem internet** e vira app no celular (iPhone e Android).
- **Sincronização opcional** entre PC e celular com uma conta grátis sua no Supabase.
- **Cálculos em centavos inteiros**, cobertos por testes: nunca tem erro de arredondamento.

<img src="docs/cartoes.jpg" alt="Tela de cartões de crédito do Antiliso" width="800">

> **English:** Antiliso is a Brazilian Portuguese personal finance app (React + TypeScript, offline-first PWA). It handles bank accounts, credit cards with statements and installments, subscriptions, goals, budgets, investments and reports. It imports OFX/CSV bank statements and can sync between devices through your own free Supabase project. Data is stored locally in IndexedDB. To run it: `npm install && npm run dev`. Translations and contributions are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Como abrir (o jeito fácil)

O mais simples é baixar o **Antiliso.exe** em [Releases](https://github.com/Dokaxz/prumo-antiliso/releases/latest) e dar dois cliques (veja a seção abaixo). Para rodar a partir do código:

1. Instale o [Node.js](https://nodejs.org), baixe este repositório e abra a pasta dele.
2. Dê **dois cliques em `Abrir Antiliso.bat`**.
3. O navegador abre sozinho em **http://localhost:4173**. Deixe a janela preta aberta enquanto usa o app; para fechar o Antiliso, feche essa janela.

Na primeira vez ele instala o que precisa (1–2 minutos, precisa de internet). Depois abre em poucos segundos.

> Dica: entre sempre pelo `Abrir Antiliso.bat` e no mesmo navegador. Os dados ficam guardados no navegador, ligados ao endereço `localhost:4173`.

## Antiliso.exe (Windows, sem instalar nada)

Em [Releases](https://github.com/Dokaxz/prumo-antiliso/releases/latest) há o **Antiliso.exe**: um único arquivo que abre o Antiliso sem precisar instalar nada (nem Node).

- **Dois cliques** abrem o app no navegador e uma janela preta com o **QR code para o celular** (mesmo Wi-Fi). Feche a janela para encerrar.
- **Na primeira vez**, o Windows pergunta se o Antiliso pode usar a rede: clique em **Permitir acesso** — sem isso, o celular não conecta pelo exe. Se a pergunta não aparecer, libere em *Segurança do Windows › Firewall e proteção de rede › Permitir um aplicativo pelo firewall › Permitir outro aplicativo* (escolha o Antiliso.exe e marque **Pública**). O `Abrir Antiliso.bat` já funciona com o celular sem essa etapa.
- Usa o mesmo endereço do atalho (localhost:4173): no mesmo navegador, os **dados são os mesmos**.
- Dá para **copiar o arquivo para outro computador** com Windows e testar lá (os dados de cada computador ficam nele).
- Ele tem cerca de 100 MB porque leva junto o motor que roda o app.
- Se o Windows avisar “Windows protegeu o computador” (acontece com arquivos baixados), clique em **Mais informações › Executar assim mesmo** — o exe não tem assinatura digital paga.
- Mudou algo no app? Dê dois cliques em **Gerar Antiliso.exe.bat** para gerar o exe de novo.

## Trazer os dados do seu banco (importar extrato)

O Antiliso não pede a senha do banco (e nenhum app deve pedir). Em vez disso, você importa o arquivo do extrato:

1. No app ou site do banco, abra o extrato da conta ou a fatura do cartão e procure **Exportar / Baixar**. Escolha **OFX** (melhor) ou **CSV**.
2. No Antiliso: **Movimentações › Importar extrato** (ou no menu da conta / do cartão).
3. Escolha o arquivo e para onde vai: **extrato da conta → uma conta**; **fatura → um cartão**.
4. Confira a lista: o Antiliso sugere a categoria de cada lançamento e você pode mudar o tipo, a categoria ou desmarcar linhas.
5. Clique em **Importar**.

O que ele cuida sozinho:

- **Não duplica**: importar o mesmo arquivo de novo marca as linhas como “Já importado”. Lançamentos parecidos que você fez à mão aparecem como “Possível duplicado”.
- **Pagamento de fatura** no extrato da conta vira pagamento do cartão (não é despesa — as compras já estão no cartão). **Aplicações e resgates** ficam de fora para você registrar em Investimentos.
- Na fatura do cartão, **“Parcela 3/10”** cria as parcelas restantes nas faturas seguintes, e o **pagamento recebido** não vira estorno. O mês da fatura é detectado, mas você pode trocar.
- Com OFX da conta, ele compara o saldo do banco com o do Antiliso e oferece **ajustar o saldo inicial** para bater.
- Errou? **Desfazer importação** logo depois.

## Instalar no iPhone como app (funciona em qualquer lugar)

Para usar no iPhone fora de casa e sem o computador ligado, publique o app uma vez:

1. Dê dois cliques em **`Publicar Antiliso.bat`**. Ele prepara a pasta **dist** e abre o site do **Netlify** (hospedagem grátis).
2. No Netlify, entre ou crie uma **conta grátis** e **arraste a pasta dist** para a área de arrastar e soltar.
3. Anote o endereço que aparecer (termina com **.netlify.app**).
4. No iPhone, abra esse endereço no **Safari** › **Compartilhar** › **Adicionar à Tela de Início**.

Pronto: o Antiliso vira um ícone na Tela de Início, abre em tela cheia e **funciona até sem internet**.

- **Seus dados não vão para o Netlify**: só o app vazio fica lá. Cada aparelho guarda os próprios dados (o app pede ao iPhone para não apagá-los). Para ter os mesmos dados no PC e no iPhone, ligue a sincronização (seção abaixo).
- Para levar os dados do computador: *Baixar backup* no PC, envie o arquivo para o iPhone e use *Restaurar backup* no app instalado.
- Para atualizar o app depois: rode o `Publicar Antiliso.bat` de novo e arraste a pasta **dist** nova na aba **Deploys** do mesmo site no Netlify.
- Um app de verdade na App Store exige um Mac e conta de desenvolvedor Apple (cerca de US$ 99/ano) — o app instalado pela Tela de Início dá a mesma experiência sem custo.

## Usar no celular pela rede de casa

1. No computador, abra o Antiliso pelo `Abrir Antiliso.bat`. A janela preta mostra o endereço para o celular e um QR code.
2. Conecte o celular **no mesmo Wi-Fi** da casa.
3. Aponte a **câmera do celular para o QR code** e toque no link. O QR também aparece no app do computador: ícone de **celular** no topo (ou Configurações › Celular). Se preferir, digite o endereço no navegador do celular (algo como `http://192.168.0.10:4173`).
4. Para abrir como aplicativo, adicione à tela inicial:
   - **iPhone (Safari):** botão Compartilhar › *Adicionar à Tela de Início*.
   - **Android (Chrome):** menu ⋮ › *Adicionar à tela inicial* (ou *Instalar app*).

Bom saber:

- O computador precisa estar **ligado com a janela do Antiliso aberta** para o celular acessar.
- **Os dados do celular ficam no celular**, separados do computador (a menos que você ligue a sincronização). Para levar o que já cadastrou: no computador, *Baixar backup*; envie o arquivo para o celular (WhatsApp, e-mail, Drive) e use *Restaurar backup* no celular.
- No iPhone, o ícone da tela inicial guarda os dados separado do Safari: depois de adicionar, use sempre pelo ícone.
- Se o roteador mudar o endereço do computador, o Antiliso aparece vazio no endereço novo (os dados ficam no antigo). Faça backup de vez em quando.
- **Não abriu?** Confira se os dois estão no mesmo Wi-Fi. Se o Windows perguntar sobre o firewall, clique em *Permitir acesso*.

## Mesmos dados no PC e no celular (sincronização)

Sem a sincronização, cada aparelho guarda os próprios dados. Ligando, o Antiliso continua salvando tudo no aparelho (e funcionando sem internet), mas também manda cada mudança para uma conta sua, grátis, no **Supabase**, e os outros aparelhos recebem em segundos.

Faça uma vez (uns 10 minutos):

1. **Crie a conta e o projeto**: entre em https://supabase.com, crie uma conta grátis e clique em **New project**. Dê um nome (ex.: `antiliso`) e escolha a região **South America (São Paulo)**. A senha do banco que ele pede não é usada no Antiliso.
2. **Crie as tabelas**: no Antiliso, vá em **Configurações › Sincronização** e clique em **Copiar código SQL** (é o mesmo conteúdo do arquivo `supabase/schema.sql`). No Supabase, abra **SQL Editor › New query**, cole e clique em **Run**. Deve aparecer “Success. No rows returned”.
3. **Recomendado: desligue a confirmação de e-mail**. Em **Authentication › Sign In / Providers › Email**, desligue **Confirm email** e clique em **Save**. Assim a conta do Antiliso funciona na hora, sem precisar abrir e-mail.
4. **Copie o endereço e a chave pública**: botão **Connect** no topo do projeto (ou **Project Settings › API Keys**). Copie o **Project URL** e a **Publishable key** (começa com `sb_publishable_`; em projetos antigos, a chave **anon public**) e cole em **Configurações › Sincronização**.
5. **Crie sua conta no Antiliso**: na mesma tela, escolha **Criar conta** e informe um e-mail e uma senha (é o login do Antiliso, guardado no seu Supabase). Se o aparelho e a nuvem já tiverem dados, o app pergunta o que fazer:
   - **Usar os dados deste aparelho**: no primeiro aparelho, para mandar para a nuvem o que você já cadastrou.
   - **Usar os dados da nuvem**: recomendado no segundo aparelho.
   - **Juntar os dois**: mantém o que existe nos dois lados (lançamentos feitos nos dois aparelhos podem aparecer em dobro).
6. **No celular**: no PC, abra **Configurações › Sincronização › Conectar outro aparelho** e aponte a câmera do celular para o QR code. O Antiliso abre no celular com o projeto já preenchido; toque em **Entrar** com o mesmo e-mail e senha. Sem o QR, abra o Antiliso no celular, vá em **Configurações › Sincronização** e cole o mesmo Project URL e a mesma chave.

Bom saber:

- **Nunca cole a chave _secret_ nem a _service_role_**: o Antiliso recusa essas chaves. A chave pública pode ficar no app, porque quem protege os dados é o seu login e as regras de segurança criadas pelo código SQL (cada conta só enxerga as próprias linhas).
- Sem internet, o app continua funcionando e manda as mudanças quando a conexão voltar. Para mandar na hora, use **Sincronizar agora**.
- No plano grátis do Supabase, o projeto **pausa depois de uma semana sem uso**. Se a sincronização parar, entre no site do Supabase e reative o projeto (**Restore project**).
- **Sair da conta neste aparelho** só para a sincronização: os dados daqui continuam como estão, e você pode entrar de novo quando quiser.

## Primeiros passos

1. **Cadastre uma conta** (conta corrente, poupança, carteira digital ou dinheiro) com o saldo de hoje.
2. **Adicione seus cartões de crédito**: limite, dia de fechamento e dia de vencimento. Personalize a aparência (cores, estilo, efeitos) com prévia ao vivo.
3. Use o botão **“Novo lançamento”** (ou a tecla **N**) para registrar despesas, receitas, compras no cartão e transferências.
4. Cadastre **assinaturas e contas fixas** em “Assinaturas”: elas são lançadas sozinhas na data certa.

Quer explorar antes? Em **Configurações › Dados e backup › Carregar dados de demonstração** (dados fictícios, com faixa de aviso; apague com um clique).

## Onde ficam meus dados

- Ficam salvos **neste computador, dentro do navegador** (IndexedDB) — continuam lá ao fechar e abrir.
- Não aparecem em outro navegador ou aparelho, a menos que você ligue a **sincronização**. Para guardar ou levar uma cópia: **Configurações › Dados e backup › Baixar backup** (arquivo `.json`, com anexos). Para recuperar: **Restaurar backup**.
- Faça backup de vez em quando — limpar os dados do navegador apaga o Antiliso também.

## Atalhos

- **Ctrl + K** ou **/** — busca global (compras, receitas, cartões, faturas, contas, valores como `45,90`).
- **N** — nova despesa.
- Ícone de **olho** no topo — ocultar valores.

## Aparência

O Antiliso é **preto e branco**: branco sobre preto no tema escuro e preto sobre branco no claro. Cor aparece só em alertas importantes (fatura vencida, conta atrasada). Quem preferir pode voltar a usar cores em **Configurações › Perfil e aparência › Cores do app**.

## Como os cálculos funcionam

- Todo valor é guardado em **centavos inteiros**: não existe erro de arredondamento (0,10 + 0,20 = 0,30).
- **Fatura do cartão**: compras feitas *antes* do dia de fechamento entram na fatura do mês; no dia do fechamento ou depois, na seguinte (por isso o “melhor dia de compra” é o próprio dia do fechamento). Fechamento no dia 31 se ajusta a meses curtos.
- **Parcelas**: a 1ª entra na fatura da compra e as demais nos meses seguintes. Centavos que sobram ficam na 1ª parcela (R$ 100,00 em 3x = 33,34 + 33,33 + 33,33).
- **Limite disponível** = limite − (tudo que foi comprado, inclusive parcelas futuras − pagamentos).
- **Pagar a fatura não é despesa**: o dinheiro sai da conta e o limite é liberado, sem contar a compra duas vezes. Pagar uma fatura ainda aberta vira “pagamento antecipado”.
- **Transferências** entre contas e **aportes/resgates** de investimentos não são receita nem despesa.
- **Despesas no cartão** contam mês a mês, pela parcela (uma TV em 10x pesa 1/10 por mês nos relatórios e no orçamento).
- **Patrimônio líquido** = contas + investimentos − dívidas de cartão.
- **Investimentos** não usam cotações automáticas: você informa o valor atual quando consultar o extrato.

## Para quem desenvolve

```bash
npm install
npm run dev        # desenvolvimento em http://localhost:5173
npm test           # testes das regras financeiras
npm run build      # versão final em dist/
```

Tecnologias: React 19, TypeScript, Vite, Tailwind CSS 4, Recharts, Lucide, Zustand, Zod, date-fns. Estrutura:

- `src/domain/` — regras financeiras puras e testadas (faturas, parcelas, saldos, recorrências, metas, relatórios, alertas, busca, importação de extrato).
- `src/data/` — camada de armazenamento (`Repository`), store com desfazer e automações.
- `src/features/` — formulários; `src/pages/` — telas; `src/components/` — interface reutilizável.

### Sincronização (Supabase)

- O armazenamento continua local (IndexedDB). A sincronização embrulha o repositório local: cada mudança entra numa fila (`prumo:sync-outbox`) e é enviada ao Supabase quando há conexão; depois o app busca o que mudou nos outros aparelhos (`src/data/sync/`).
- `supabase/schema.sql` cria as tabelas, os índices e a segurança por usuário (RLS: cada conta só enxerga as próprias linhas). Lançamentos automáticos usam ids determinísticos para não duplicar entre aparelhos.
- O endereço e a chave pública normalmente são colados em **Configurações › Sincronização** (ficam em `prumo:sync-config`). Para publicar uma versão já configurada, copie `.env.example` para `.env` e preencha `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` antes do build.
- `npm test` inclui testes que simulam dois aparelhos sincronizando com um Supabase em memória.
