'use strict';

/**
 * Adds attachment + transcript support to messages so the same table can store
 * text, voice, image, and (future) file messages. `content` becomes nullable
 * because a voice message can be just an audio file with no caption.
 */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('messages', 'attachmentPath', {
      type: Sequelize.STRING(512),
      allowNull: true,
      defaultValue: null,
    });
    await queryInterface.addColumn('messages', 'attachmentType', {
      type: Sequelize.ENUM('audio', 'image', 'file'),
      allowNull: true,
      defaultValue: null,
    });
    await queryInterface.addColumn('messages', 'transcript', {
      type: Sequelize.TEXT,
      allowNull: true,
      defaultValue: null,
    });

    // Voice messages may have no caption — let content be nullable.
    await queryInterface.changeColumn('messages', 'content', {
      type: Sequelize.TEXT,
      allowNull: true,
    });

    await queryInterface.addIndex('messages', ['attachmentType'], {
      name: 'idx_messages_attachment_type',
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeIndex('messages', 'idx_messages_attachment_type');
    await queryInterface.changeColumn('messages', 'content', {
      type: Sequelize.TEXT,
      allowNull: false,
    });
    await queryInterface.removeColumn('messages', 'transcript');
    await queryInterface.removeColumn('messages', 'attachmentType');
    await queryInterface.removeColumn('messages', 'attachmentPath');
  },
};
