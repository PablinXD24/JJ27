# OmniStock & Caixa 📦⚡

Aplicação Web Responsiva Mobile-First de Controle de Entrada e Saída (Estoque e Caixa / PDV) para Lojas de Varejo com persistência em nuvem em tempo real (Firebase), leitura de código de barras e QR Code via câmera mobile, gerador de etiquetas e recibo térmico de 80mm.

## 📱 Destaques da Experiência Mobile-First
- **Rolagem Natural e Fluida:** Estrutura otimizada com `min-height: 100dvh`, sem bloqueios de scroll na página principal, listas ou modais (`overscroll-behavior: contain`).
- **Alvos de Toque Ergonômicos:** Botões, controles de quantidade (`+` / `-`), abas e chips de filtro com no mínimo `48px` de altura/largura para fácil operação com uma mão.
- **Teclados Virtuais Adequados:** Campos numéricos com `inputmode="decimal"` e `inputmode="numeric"`, e busca com `enterkeyhint="search"` e `font-size: 16px` para impedir zoom automático.
- **Terminal PDV com Scanner Mobile:** Botão proeminente de escaneamento de código de barras por câmera no topo, seletor de modo SAÍDA/ENTRADA com alto contraste e confirmação rápida.
- **Modais Deslizantes:** Interface com drag handle no mobile, fixação de cabeçalho e fechamento ao tocar no backdrop.
- **Cards Responsivos:** Substituição automática de tabelas extensas por cards visuais estruturados em smartphones.
- **Respeito a Áreas Seguras (Safe Area):** Compatibilidade total com entalhes (notches) e barras de gestos do iOS e Android (`viewport-fit=cover`).

## 🚀 Tecnologias Utilizadas
- **HTML5 & CSS3:** Design System moderno **Liquid Glass** com suporte a Tema Claro e Escuro.
- **JavaScript Puro (ES6+):** Arquitetura assíncrona, reativa e modularizada.
- **Firebase Authentication:** Login com E-mail/Senha, Google oficial (`signInWithPopup`) e Modo Convidado local.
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
