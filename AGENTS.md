# Imovia · regras do projeto

## O que é
Portal imobiliário de classificados com marca própria, em construção a partir do painel de gestão de carteira. Quem vende é o corretor pessoa física ou a imobiliária anunciante. O portal é vitrine de anúncios e cobra assinatura, destaque e serviço do anunciante.

## Regras que não se quebram
- O portal não negocia, não recebe sinal, não recebe comissão sobre venda e não se chama imobiliária nem corretora. Sem CRECI-J enquanto for só vitrine.
- Todo anúncio público mostra nome do corretor ou imobiliária responsável e o CRECI, F ou J.
- Só entra imóvel com autorização escrita do proprietário. Imóvel de parceiro, só com parceria ou autorização documentada.
- O contato do interessado cai direto no WhatsApp do corretor anunciante. Lead do anúncio de um corretor é dele; parceria fifty só quando outro corretor traz o próprio cliente, combinada antes por escrito.
- Cadastro de corretor só libera depois de validar o CRECI informado.
- Mobile primeiro: corretor e comprador estão no celular. Alvo de toque mínimo de 44px, navegação inferior, leitura rápida, instalação como aplicativo e consulta offline da carteira.

## Como trabalhamos
- `main` é a versão oficial. Cada frente trabalha em branch própria e entra por pull request revisado.
- Muse e ChatGPT dividem frentes sem editar o mesmo arquivo ao mesmo tempo.
- Nunca commitar `.env`, chave secreta ou `service_role`. No navegador só chave pública publishable ou anon do Supabase, com RLS ativo.
- Dados de demonstração são fictícios. Nada de dado real de cliente em seed, teste ou print.

## Arquitetura atual
- HTML, CSS e JavaScript puro, sem framework, publicado na Vercel.
- `app.js` painel e navegação; `forms.js` cadastros; `repo.js` persistência local e Supabase; `mercado.js` e `api/mercado.js` notícias; `portais.js` XML VRSync; `insights.js` inteligência da carteira.
- Próxima fundação: tabelas relacionais no Supabase para corretores, imóveis, fotos, leads e planos, com RLS por dono do dado e leitura pública só do anúncio aprovado.
