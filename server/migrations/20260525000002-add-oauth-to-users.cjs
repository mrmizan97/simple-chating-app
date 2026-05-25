'use strict';

/**
 * Adds OAuth fields so users can sign up via Google or GitHub without a
 * local password. Existing local-auth users keep working — provider is null
 * for them and password stays required there. Password becomes nullable so
 * an OAuth-only account can exist with no password row.
 */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('users', 'provider', {
      type: Sequelize.STRING(20),
      allowNull: true,
      defaultValue: null,
    });
    await queryInterface.addColumn('users', 'providerId', {
      type: Sequelize.STRING(255),
      allowNull: true,
      defaultValue: null,
    });

    // OAuth users won't have a local password.
    await queryInterface.changeColumn('users', 'password', {
      type: Sequelize.STRING(255),
      allowNull: true,
    });

    await queryInterface.addIndex('users', ['provider', 'providerId'], {
      name: 'idx_users_provider',
      unique: true,
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeIndex('users', 'idx_users_provider');
    await queryInterface.changeColumn('users', 'password', {
      type: Sequelize.STRING(255),
      allowNull: false,
    });
    await queryInterface.removeColumn('users', 'providerId');
    await queryInterface.removeColumn('users', 'provider');
  },
};
