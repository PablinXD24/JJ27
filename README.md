# OmniStock & Caixa V2.1 📦⚡

Sistema de Controle de Entrada e Saída (Estoque e Caixa / PDV) para Lojas de Varejo com persistência em nuvem em tempo real (Firebase), leitura de código de barras e QR Code via câmera mobile, gerador de etiquetas e recibo térmico de 80mm.

## 🚀 Tecnologias Utilizadas
- **HTML5 & CSS3:** Design System moderno **Liquid Glass** com suporte a Tema Claro e Escuro.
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
