# Imovia

[Aplicativo publicado](https://imovia-gestao.vercel.app) para gestão de imóveis de venda e locação.

## Execução local

Use Node.js 22 ou superior. Execute `npm run build` para gerar a pasta `dist/`. Para testar o painel e a função de notícias juntos, rode `npx vercel dev` na raiz. Um servidor estático em `dist/` permite testar os cadastros, mas não executa a API de notícias.

## Onde trabalhar

- `index.html`, `app.js` e `style.css` definem o painel, a navegação, a busca e a agenda.
- `forms.js` e `forms.css` cuidam dos cadastros e validações.
- `repo.js` gerencia a persistência. `seed.js` contém os exemplos fictícios.
- `mercado.js`, `mercado.css` e `api/mercado.js` exibem e consultam notícias de mercado.
- `portais.js` gera um XML VRSync de teste por imóvel disponível. A sincronização com os portais ainda não está ativa.

## Dados e configuração

Por padrão, a demonstração salva os dados no navegador. Use dados fictícios. O banco remoto ainda precisa ser provisionado e validado, incluindo as permissões de acesso. O build aceita `SUPABASE_URL` e `SUPABASE_PUBLISHABLE_KEY` em conjunto. Esses valores são enviados ao navegador. Nunca use uma chave secreta ou de serviço.

A versão original foi publicada diretamente na Vercel. Confirme a configuração do deploy antes de assumir que alterações na branch main chegam à produção.
