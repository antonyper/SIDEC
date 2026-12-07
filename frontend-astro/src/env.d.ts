declare namespace App {
  interface Locals {
    user: {
      id: number;
      username: string;
      nombre: string;
      rol: 'ADMIN' | 'OPERADOR';
    } | null;
    token: string | null;
  }
}
