# Contas em Dia

Aplicação de planejamento financeiro pessoal por mês, com edição de faturas, contas fixas, entradas, compras parceladas e reembolsos. Inclui saldo mensal, acompanhamento dos limites dos cartões e histórico de alterações das faturas.

## Executar no computador

Instale Node.js 24 ou superior, que inclui npm. O projeto utiliza as bibliotecas nativas do Node e dispensa a instalação de dependências adicionais.

Na pasta do projeto, execute

```bash
npm run dev
```

Abra <http://127.0.0.1:8787> no navegador. Para encerrar, use `Ctrl+C` no terminal. Para iniciar novamente, execute o mesmo comando.

A primeira execução cria as tabelas vazias. Cadastre seus cartões e lançamentos pela interface. Os dados são persistidos em `.local/contas.sqlite` e reaparecem quando o servidor é iniciado novamente.

O servidor local atende exclusivamente no próprio computador e usa uma identidade local única. Para usar outra porta, configure a variável de ambiente `PORT`. Para escolher outra pasta de dados, configure `CONTAS_DATA_DIR`.

## Dados e backup

Esta distribuição contém o código e o esquema das tabelas. Cartões, pessoas, lançamentos, pagamentos, saldos e histórico começam vazios.

Em **Configurações**, é possível baixar e restaurar um backup. A pasta `.local`, arquivos de banco, backups, configurações de hospedagem e arquivos de ambiente estão cobertos pelo `.gitignore`.

## Publicar o código no GitHub

Crie um repositório vazio na sua conta e execute os comandos abaixo nesta pasta. Substitua `SEU_USUARIO` e o nome do repositório conforme necessário.

```bash
git init
git add .
git commit -m "Adiciona projeto Contas em Dia"
git branch -M main
git remote add origin https://github.com/SEU_USUARIO/contas-em-dia.git
git push -u origin main
```

Seu colega poderá clonar o repositório e executar `npm run dev`. Cada cópia mantém seu próprio banco local.

## Estrutura

- `dist/app.mjs` contém a interface e os formulários.
- `dist/model.mjs` contém os cálculos e as validações financeiras.
- `dist/index.html` e `dist/style.css` compõem a apresentação.
- `worker/index.mjs` implementa a API e a persistência.
- `worker/build.mjs` reúne a aplicação no Worker.
- `scripts/dev.mjs` executa a aplicação com SQLite local.
- `drizzle/0000_contas.sql` define a tabela de armazenamento.

Para gerar o Worker, execute `npm run build`. O resultado é criado em `dist/server/index.js`.

## Hospedagem

O GitHub armazena o código do projeto. A aplicação completa utiliza uma API e banco de dados, portanto a execução online exige hospedagem com backend.

O Worker foi desenvolvido para Cloudflare Workers com um binding D1 chamado `DB`. Nessa modalidade, aplique o esquema SQL e configure uma camada de autenticação confiável que forneça `oai-authenticated-user-id`. A tabela guarda o planejamento de um único proprietário. O servidor de desenvolvimento é destinado ao uso local.

Uma implantação via Sites exige a criação de um projeto próprio e sua configuração de hospedagem. As credenciais e a identificação da implantação de origem foram excluídas desta distribuição.
