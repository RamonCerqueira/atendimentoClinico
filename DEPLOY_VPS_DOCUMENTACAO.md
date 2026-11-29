# Documentação de Deploy na VPS — Cuida e Amor

> **Data do registro:** 27/11/2026  
> **Servidor (VPS):** `185.189.1.68` (Ubuntu 24.04.5 LTS, Node `v20.20.2`, npm `10.8.2`, Nginx, PM2, Certbot)  
> **Acesso SSH:** `ssh root@185.189.1.68` *(não salvar senhas ou segredos do `.env` neste arquivo para evitar exposição no GitHub)*

---

## 1. Como estava antes

### Na VPS (`185.189.1.68`)
- Apenas **1 projeto** em produção:
  - **Nome PM2:** `cursocuidaamor`
  - **Diretório:** `/var/www/cursocuidaamor`
  - **Repositório Git:** `https://github.com/RamonCerqueira/CURSOCUIDAAMOR.git`
  - **Porta interna:** `3001`
- **Nginx:** `/etc/nginx/sites-available/cursocuidaamor` escutando na porta `80` (`default_server`, `server_name _;`) fazendo proxy para `http://127.0.0.1:3001` (sem HTTPS).
- **Firewall (UFW):** ativo, liberando apenas `OpenSSH` (22) e `Nginx Full` (80/443).

### No DNS (`cuidaeamor.com.br`)
- O domínio está no painel da **Locaweb**, mas os **Servidores DNS (Nameservers)** estavam apontando para a **Hostinger**:
  - Primário: `ns1.dns-parking.com`
  - Secundário: `ns2.dns-parking.com`
- Registros que estavam ativos na Hostinger:
  - **Site principal (`A`):** `89.116.213.58` e `147.79.105.64`
  - **E-mails (`MX`):** `mx1.hostinger.com` (prioridade `5`) e `mx2.hostinger.com` (prioridade `10`)
  - **SPF (`TXT`):** `v=spf1 include:_spf.mail.hostinger.com ~all`

---

## 2. Como está agora

### Projetos rodando na VPS (`185.189.1.68`)

| Projeto | URL (HTTPS) | Diretório na VPS | PM2 | Porta | Repositório Git |
|---|---|---|---|---|---|
| **Curso Cuida e Amor** | https://curso.cuidaeamor.com.br/ | `/var/www/cursocuidaamor` | `cursocuidaamor` | `3001` | `RamonCerqueira/CURSOCUIDAAMOR` |
| **Atendimento Clínico** | https://clinico.cuidaeamor.com.br/ | `/var/www/atendimentoClinico` | `atendimentoClinico` | `3002` | `RamonCerqueira/atendimentoClinico` |

### Configurações aplicadas na VPS
- **Ambiente (`atendimentoClinico`):** `/var/www/atendimentoClinico/.env` configurado com `NODE_ENV="production"` (demais variáveis `DATABASE_URL` e `JWT_SECRET` copiadas do `.env` local).
- **PM2:** ambos os processos ativos e salvos com `pm2 save`.
- **Nginx:**
  - `/etc/nginx/sites-available/cursocuidaamor` → `curso.cuidaeamor.com.br` → `http://127.0.0.1:3001`
  - `/etc/nginx/sites-available/atendimentoClinico` → `clinico.cuidaeamor.com.br` → `http://127.0.0.1:3002`
- **SSL / HTTPS (Certbot / Let's Encrypt):**
  - Certificados emitidos para `curso.cuidaeamor.com.br` e `clinico.cuidaeamor.com.br` (válidos até `2027-02-25`, com **renovação automática** configurada pelo Certbot e redirecionamento automático HTTP → HTTPS).

### No DNS (Locaweb)
- Nameservers alterados para os da **Locaweb**:
  - `ns1.locaweb.com.br`
  - `ns2.locaweb.com.br`
  - `ns3.locaweb.com.br`
- Entradas criadas na Zona de DNS da Locaweb:
  - `curso` → `A` → `185.189.1.68`
  - `clinico` → `A` → `185.189.1.68`

---

## 3. Como atualizar o código (Deploy via Git)

### Atualizar o Atendimento Clínico (`clinico.cuidaeamor.com.br`)
```bash
ssh root@185.189.1.68
cd /var/www/atendimentoClinico
git pull
npm install
npm run build
pm2 restart atendimentoClinico
```

### Atualizar o Curso (`curso.cuidaeamor.com.br`)
```bash
ssh root@185.189.1.68
cd /var/www/cursocuidaamor
git pull
npm install
npm run build
pm2 restart cursocuidaamor
```

---

## 4. Como resolver se houver algum problema

### Problema 1: O site principal (`cuidaeamor.com.br`) ou os e-mails (`@cuidaeamor.com.br`) pararam de funcionar
Como os nameservers foram alterados da Hostinger para a Locaweb, a Zona de DNS da Locaweb estava com o IP antigo `186.202.157.79` e registros `locamail.com.br`.

**Solução A — Ajustar na Zona de DNS da Locaweb (mantendo tudo na Locaweb):**
Atualize/crie na Locaweb os registros da Hostinger:

| Tipo | Entrada | Conteúdo | Prioridade |
|---|---|---|---|
| `A` | `.` *(ou `@`)* | `89.116.213.58` | — |
| `A` | `.` *(ou `@`)* | `147.79.105.64` | — |
| `CNAME` | `www` | `cuidaeamor.com.br` | — |
| `MX` | `.` *(ou `@`)* | `mx1.hostinger.com` | `5` |
| `MX` | `.` *(ou `@`)* | `mx2.hostinger.com` | `10` |
| `TXT` | `.` *(ou `@`)* | `v=spf1 include:_spf.mail.hostinger.com ~all` | — |

**Solução B — Voltar os nameservers para a Hostinger (reversão completa):**
1. Na Locaweb, volte os nameservers para `ns1.dns-parking.com` e `ns2.dns-parking.com`.
2. Na Hostinger, adicione apenas os 2 registros `A`: `curso` → `185.189.1.68` e `clinico` → `185.189.1.68`.

---

### Problema 2: Um dos sistemas (`curso` ou `clinico`) ficou fora do ar / erro 502 Bad Gateway
Conecte na VPS e verifique o PM2:
```bash
pm2 list
pm2 logs atendimentoClinico --lines 50
pm2 logs cursocuidaamor --lines 50
```
Para reiniciar:
```bash
pm2 restart atendimentoClinico
# ou
pm2 restart cursocuidaamor
```

---

### Problema 3: Navegador mostra `DNS_PROBE_FINISHED_NXDOMAIN`
Geralmente é cache local de DNS no Windows. No Prompt de Comando ou PowerShell:
```powershell
ipconfig /flushdns
```
Ou teste em uma janela anônima / outro dispositivo (ex.: 4G do celular).

---

### Problema 4: Erro no Nginx após alguma alteração
Teste a sintaxe e recarregue o serviço:
```bash
nginx -t
systemctl reload nginx
```

---

### Problema 5: Certificado HTTPS (SSL) expirado ou falhando
Verifique o status e force a renovação pelo Certbot:
```bash
certbot certificates
certbot renew --dry-run
```
Se precisar reemitir manualmente:
```bash
certbot --nginx -d clinico.cuidaeamor.com.br --redirect
certbot --nginx -d curso.cuidaeamor.com.br --redirect
```
