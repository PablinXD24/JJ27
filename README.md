# OmniStock & Caixa V2.3 📦⚡

Sistema de Controle de Entrada e Saída (Estoque e Caixa / PDV) para Lojas de Varejo com persistência em nuvem em tempo real (Firebase), responsividade total para WebApp Mobile (PWA), leitura de código de barras e QR Code via câmera mobile, gerador de etiquetas e recibo térmico de 80mm.

## 📱 Recursos de WebApp Mobile (PWA)
- **Instalação Nativa (PWA):** Instale como aplicativo standalone no Android (Chrome/Edge) e iOS (Safari - "Adicionar à Tela de Início").
- **Barra Flutuante de Checkout (PDV):** Acesso rápido aos totais e finalização da venda em telas mobile sem necessidade de rolar longas listas.
- **Modais em Bottom-Sheet:** Interface deslizante de baixo para cima com handle tátil e fechamento ao tocar no backdrop.
- **Controles de Câmera & Lanterna:** Scanner integrado com alternância de câmera e botão de lanterna (torch) em dispositivos compatíveis.
- **Teclados Virtuais Otimizados:** Campos numéricos com `inputmode="decimal"` e `inputmode="numeric"`, e busca com `enterkeyhint="search"`.
- **Feedback Tátil Háptico & Sonoro:** Vibração háptica de confirmação ao bipar, adicionar produtos e finalizar movimentações.
- **Respeito a Áreas Seguras (Safe Area):** Compatibilidade com entalhes (notches) e barras de navegação gestual do iOS/Android (`viewport-fit=cover`).

## 🚀 Tecnologias Utilizadas
- **HTML5 & CSS3:** Design System moderno **Liquid Glass** com suporte a Tema Claro e Escuro.
- **PWA (Progressive Web App):** Manifesto oficial (`manifest.webmanifest`), ícones adaptativos e Service Worker (`sw.js`).
- **JavaScript Puro (ES6+):** Arquitetura assíncrona e modular.
- **Firebase Authentication:** Login com E-mail/Senha e autenticação oficial com o Google (`signInWithPopup`).
- **Firebase Realtime Database:** Sincronização instantânea multi-dispositivo via listeners `onValue`.
- **Html5Qrcode:** Scanner de código de barras (EAN-13, Code-128) e QR Code direto pela câmera do celular com modo contínuo.
- **QRCode.js & JsBarcode:** Geração de etiquetas de gôndola e produtos com impressão formatada `@media print`.
- **Chart.js:** Gráficos diários comparativos de Entradas vs. Saídas no Dashboard.

---

## 🔒 Regras de Segurança do Firebase (Realtime Database)
Acesse o **Firebase Console** > **Realtime Database** > aba **Regras (Rules)** e cole o conteúdo de `database.rules.json`:

```json
{
  "rules": {
    "stores": {
      "$uid": {
        ".read": "auth != null && auth.uid === $uid",
        ".write": "auth != null && auth.uid === $uid",
        "products": {
          ".indexOn": ["sku", "category", "createdAt"],
          "$productId": {
            ".validate": "newData.hasChildren(['name', 'sku']) && newData.child('sku').isString() && newData.child('name').isString()"
          }
        },
        "movements": {
          ".indexOn": ["date", "type", "status"],
          "$movementId": {
            ".validate": "newData.hasChildren(['type', 'items', 'total', 'date']) && newData.child('total').isNumber()"
          }
        },
        "settings": {
          ".validate": "true"
        }
      }
    }
  }
}
```

---

## 🌐 Domínio Autorizado no Firebase (GitHub Pages)
Para permitir o login com o Google no seu GitHub Pages:
1. Acesse o **Firebase Console** no projeto `jj26-d5c78`.
2. Vá em **Authentication** > aba **Configurações** > **Domínios autorizados**.
3. Adicione o seu domínio: `pablinxd24.github.io`.

---

## 💻 Como Rodar
- **Online (GitHub Pages):** Acesse diretamente `https://pablinxd24.github.io/JJ27/`.
- **Local:** Abra o arquivo `index.html` em qualquer navegador.
